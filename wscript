#
# This file is the default set of rules to compile a Pebble application.
#
# Feel free to customize this to your needs.
#
import os.path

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

    ctx.set_group('bundle')
    ctx.pbl_bundle(binaries=binaries,
                   js=js,
                   js_entry_file={
                       'debug': 'src/pkjs/debug-entry.js',
                       'fixtures': 'src/pkjs/fixture-entry.js',
                       'store': 'src/pkjs/store-entry.js',
                   }.get(mode, 'src/pkjs/index.js'))
