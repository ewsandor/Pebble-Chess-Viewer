#
# This file is the default set of rules to compile a Pebble application.
#
# Feel free to customize this to your needs.
#
import os.path
import re

top = '.'
out = 'build'
DEBUG_UUID = '3bb008ee-92ad-46e0-96d4-4777bd7b2b9c'


def apply_build_variant(ctx):
    mode = getattr(ctx.options, 'mode', 'release')
    if mode == 'release':
        return

    environments = [ctx.env] + list(ctx.all_envs.values())
    for env in environments:
        if not hasattr(env, 'PROJECT_INFO'):
            continue
        project_info = dict(env.PROJECT_INFO)
        display_name = {
            'fixtures': 'Chess Viewer Fixtures',
            'store': 'Chess Viewer Store Capture',
        }.get(mode, 'Chess Viewer Debug')
        project_info.update({
            'name': 'chess-viewer-' + mode,
            'uuid': DEBUG_UUID,
            'displayName': display_name,
            'shortName': display_name,
            'longName': display_name,
        })
        env.PROJECT_INFO = project_info
        env.append_value('DEFINES', ['CHESSVIEWER_DEBUG=1'])
        env.append_value('CFLAGS', ['-Og', '-g'])
        if mode == 'fixtures':
            env.append_value('DEFINES', ['CHESSVIEWER_FIXTURES=1'])
        if mode == 'store':
            env.append_value('DEFINES', ['CHESSVIEWER_STORE_CAPTURE=1'])

    ctx.env.BUNDLE_NAME = 'chess-viewer-' + mode + '.pbw'


def write_plugin_script(ctx):
    """Bundle the plugin into one file: the SDK copies `plugin.script` into the pbw as it is."""
    # Store captures never read the plugin, so they carry the release one.
    fixtures = getattr(ctx.options, 'mode', 'release') == 'fixtures'
    entry = 'src/plugin/fixture-entry.js' if fixtures else 'src/plugin/entry.js'
    require = re.compile(r"require\('([^']+)'\)")
    modules = {}

    def add(path):
        if path in modules:
            return
        modules[path] = None
        node = ctx.path.find_node(path)
        if node is None:
            ctx.fatal('Plugin module not found: ' + path)

        def resolve(match):
            if not match.group(1).startswith('.'):
                ctx.fatal('The plugin can only require local files: ' + match.group(1))
            target = os.path.normpath(os.path.join(os.path.dirname(path), match.group(1)))
            target = target.replace(os.sep, '/') + '.js'
            add(target)
            return "require('%s')" % target

        modules[path] = require.sub(resolve, node.read(encoding='utf-8'))

    add(entry)
    script = [
        '(function() {',
        'const modules = {};',
        'const loaded = {};',
        'function require(id) {',
        '  if (!loaded[id]) {',
        '    loaded[id] = {exports: {}};',
        '    modules[id](loaded[id], loaded[id].exports);',
        '  }',
        '  return loaded[id].exports;',
        '}',
    ]
    for path in sorted(modules):
        script.append("modules['%s'] = function(module, exports) {\n%s};" % (path, modules[path]))
    script.append("require('%s');\n})();\n" % entry)
    ctx.bldnode.mkdir()
    ctx.bldnode.make_node('plugin.js').write('\n'.join(script), encoding='utf-8')


def options(ctx):
    ctx.load('pebble_sdk')
    ctx.add_option('--mode', dest='mode', default='release',
                   choices=('release', 'debug', 'fixtures', 'store'),
                   help='Build mode: release, debug, fixtures, or store')


def configure(ctx):
    """
    This method is used to configure your build. ctx.load(`pebble_sdk`) automatically configures
    a build for each valid platform in `targetPlatforms`. Platform-specific configuration: add your
    change after calling ctx.load('pebble_sdk') and make sure to set the correct environment first.
    Universal configuration: add your change prior to calling ctx.load('pebble_sdk').
    """
    # The SDK checks here that the script named in package.json exists.
    write_plugin_script(ctx)
    ctx.load('pebble_sdk')
    apply_build_variant(ctx)


def build(ctx):
    ctx.load('pebble_sdk')
    apply_build_variant(ctx)
    mode = getattr(ctx.options, 'mode', 'release')

    build_worker = os.path.exists('worker_src')
    binaries = []

    cached_env = ctx.env
    for platform in ctx.env.TARGET_PLATFORMS:
        ctx.env = ctx.all_envs[platform]
        ctx.set_group(ctx.env.PLATFORM_NAME)
        ctx.env.append_value(
            'INCLUDES',
            ctx.path.get_bld().find_or_declare(ctx.env.BUILD_DIR).make_node('src').abspath())
        app_elf = '{}/pebble-app.elf'.format(ctx.env.BUILD_DIR)
        ctx.pbl_build(source=ctx.path.ant_glob('src/c/**/*.c'), target=app_elf, bin_type='app')

        if build_worker:
            worker_elf = '{}/pebble-worker.elf'.format(ctx.env.BUILD_DIR)
            binaries.append({'platform': platform, 'app_elf': app_elf, 'worker_elf': worker_elf})
            ctx.pbl_build(source=ctx.path.ant_glob('worker_src/c/**/*.c'),
                          target=worker_elf,
                          bin_type='worker')
        else:
            binaries.append({'platform': platform, 'app_elf': app_elf})
    ctx.env = cached_env

    js = ctx.path.ant_glob(['src/pkjs/**/*.js',
                            'src/pkjs/**/*.json',
                            'src/common/**/*.js'])
    excluded = {
        'release': ('debug-entry.js', 'fixture-entry.js', 'store-entry.js', 'fixtures.js'),
        'debug': ('fixture-entry.js', 'store-entry.js', 'fixtures.js'),
        'fixtures': ('debug-entry.js', 'store-entry.js'),
        'store': ('debug-entry.js', 'fixture-entry.js', 'fixtures.js'),
    }.get(mode, ())
    js = [source for source in js if source.name not in excluded]

    write_plugin_script(ctx)

    ctx.set_group('bundle')
    ctx.pbl_bundle(binaries=binaries,
                   js=js,
                   js_entry_file={
                       'debug': 'src/pkjs/debug-entry.js',
                       'fixtures': 'src/pkjs/fixture-entry.js',
                       'store': 'src/pkjs/store-entry.js',
                   }.get(mode, 'src/pkjs/index.js'))
