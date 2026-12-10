#!/usr/bin/env python3
"""Worst-case stack depth from GCC -fcallgraph-info=su output (.ci files).

Usage:
  depth.py [--platform basalt] [--leaf NAME ...] [--build build] ROOT...
  depth.py [--platform basalt] --top N          # deepest app functions overall

Reads the per-file .ci files the SDK build leaves in build/src (the normal
case: the SDK's release flags do not use LTO) or, if present, the single
build/<platform>/*.ltrans*.ci of an LTO build. The per-file suffix number is
not fixed (it depends on the SDK's platform order, and aplite is included), so
it is detected from the files under build/<platform>/. Build with the
temporary wscript flags from SKILL.md first.

For each ROOT function prints the deepest chain overall and, for each --leaf,
the deepest chain that reaches it. Leaves default to graphics_draw_text and
gbitmap_create_with_resource (firmware calls that run on the app stack).
Frames of SDK, libm and firmware functions are unknown and counted as 0, so
the results are a lower bound for the app's share; PebbleOS adds several
hundred bytes on top. Calls through function pointers (click handlers, layer
update procs, timers, AppMessage callbacks) are not edges in the graph, so name
each callback as its own ROOT. Static functions with the same name in two files
resolve to one of them.
"""
import argparse, functools, glob, os, re, sys

PLATFORMS = ('aplite', 'basalt', 'chalk', 'diorite', 'emery', 'flint', 'gabbro')
DEFAULT_LEAVES = ('graphics_draw_text', 'gbitmap_create_with_resource')


def load(files):
    nodes, edges = {}, {}
    for path in files:
        text = open(path, errors='replace').read()
        for m in re.finditer(r'node: \{ title: "([^"]+)" label: "([^"]*)"', text):
            title, label = m.groups()
            size = re.search(r'\\n(\d+) bytes', label)
            if size:
                nodes[title] = int(size.group(1))
            else:
                nodes.setdefault(title, None)
        for m in re.finditer(r'edge: \{ sourcename: "([^"]+)" targetname: "([^"]+)"', text):
            edges.setdefault(m.group(1), set()).add(m.group(2))
    defined = {}
    for title, size in nodes.items():
        if size is not None:
            defined.setdefault(short(title), title)
    return nodes, edges, defined


def short(title):
    return title.split(':')[-1]


def platform_files(build, platform):
    lto = glob.glob(os.path.join(build, platform, '*.ltrans*.ci'))
    if lto:
        return lto, True
    # build/<platform>/appinfo.auto.c.<N>.ci tells which suffix is this platform's
    own = glob.glob(os.path.join(build, platform, '*.c.[0-9]*.ci'))
    suffixes = {m.group(1) for p in own for m in [re.search(r'\.c\.(\d+)\.ci$', p)] if m}
    if len(suffixes) != 1:
        return [], False
    suffix = suffixes.pop()
    return glob.glob(os.path.join(build, 'src', '**', '*.c.%s.ci' % suffix), recursive=True), False


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--platform', default='basalt', choices=PLATFORMS)
    ap.add_argument('--build', default='build')
    ap.add_argument('--leaf', action='append')
    ap.add_argument('--top', type=int, help='list the N deepest app functions instead of ROOTs')
    ap.add_argument('roots', nargs='*')
    args = ap.parse_args()
    if not args.roots and not args.top:
        ap.error('give ROOT functions or --top N')
    files, lto = platform_files(args.build, args.platform)
    if not files:
        sys.exit('No .ci files for %s; build with -fstack-usage -fcallgraph-info=su (see SKILL.md).'
                 % args.platform)
    nodes, edges, defined = load(files)
    resolve = lambda n: n if nodes.get(n) is not None else defined.get(short(n), n)
    size = lambda n: nodes.get(n) or 0
    print('Source: %s (%d file%s)' % ('LTO' if lto else 'per-file', len(files), 's' * (len(files) > 1)))

    @functools.lru_cache(None)
    def deepest(node, leaf, stack=frozenset()):
        node = resolve(node)
        if leaf and short(node) == leaf:
            return (0, (leaf,))
        if node in stack:
            return None if leaf else (0, (short(node) + ' (recursion)',))
        best = None if leaf else (0, ())
        for child in edges.get(node, ()):
            result = deepest(child, leaf, stack | {node})
            if result and (best is None or result[0] > best[0]):
                best = result
        if best is None:
            return None
        return (size(node) + best[0], ('%s(%d)' % (short(node), size(node)),) + best[1])

    if args.top:
        app = [t for t, s in nodes.items() if s is not None and 'src/c/' in t]
        rows = sorted(((deepest(t, None)[0], t) for t in app), reverse=True)[:args.top]
        for depth, title in rows:
            print('%5d B  %s' % (depth, ' > '.join(deepest(title, None)[1])))
        return

    for leaf in [None] + (args.leaf or list(DEFAULT_LEAVES)):
        print('\n== deepest %s' % ('chain' if leaf is None else 'chain to ' + leaf))
        for root in args.roots:
            if root not in defined:
                print('%-22s not found (inlined or misspelled)' % root)
                continue
            result = deepest(defined[root], leaf)
            if result:
                print('%-22s %5d B  %s' % (root, result[0], ' > '.join(result[1])))


if __name__ == '__main__':
    main()
