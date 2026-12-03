#!/usr/bin/env python3
"""Deploy reviewed application-only commits; fail closed on unexpected changes."""
try:
    import fcntl
except ModuleNotFoundError:  # Windows can run the unit tests, but cannot safely run the deployer.
    fcntl = None
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request

REPO = Path('/opt/investitrack')
STATE = Path('/opt/investitrack-autodeploy')
ORIGIN = 'https://investitrack-ai.northcentralus.cloudapp.azure.com'
API = 'https://api.github.com/repos/AxelMS01/InvestiTrack-AI/commits/{}/check-runs?per_page=100'
IMAGE_PREFIX = 'investitrack-'
BUILD_PREFIX = 'investitrack-autobuild-'
SERVICES = {
    'identity-service': 'Backend/identity-service/',
    'proposal-service': 'Backend/proposal-service/',
    'project-service': 'Backend/project-service/',
    'document-service': 'Backend/document-service/',
    'report-service': 'Backend/report-service/',
    'audit-service': 'Backend/audit-service/',
    'api-gateway': 'Backend/API-gateway/',
    'frontend': 'front/',
}
COMPOSE = ['docker', 'compose', '-p', 'investitrack', '-f', 'docker-compose.yml',
           '-f', 'infra/azure/docker-compose.public.yml']


def run(args, *, cwd=None, capture=False, env=None):
    return subprocess.run(args, cwd=cwd or REPO, check=True, text=True,
                          stdout=subprocess.PIPE if capture else None, env=env).stdout


def changed_services(paths):
    result = set()
    for path in paths:
        if path.startswith('docs/') or path in ('README.md', 'DEPLOY_AZURE_FINAL.md'):
            continue
        if '/db/migration/' in path or path.endswith('/Dockerfile'):
            raise ValueError('Migration or Dockerfile requires manual review: ' + path)
        found = next((service for service, prefix in SERVICES.items() if path.startswith(prefix)), None)
        if not found:
            raise ValueError('Infrastructure or unrecognized change requires manual review: ' + path)
        if '/src/main/resources/application' in path or path.startswith('front/default.conf'):
            raise ValueError('Runtime configuration requires manual review: ' + path)
        result.add(found)
    return [service for service in SERVICES if service in result]


def ci_passed(payload, sha):
    if payload.get('total_count', 0) > 100:
        return False
    checks = [c for c in payload.get('check_runs', [])
              if c.get('name') == 'investitrack-ci'
              and c.get('head_sha') == sha
              and (c.get('app') or {}).get('slug') == 'github-actions']
    checks.sort(key=lambda c: c.get('id', 0), reverse=True)
    return bool(checks and checks[0].get('status') == 'completed'
                and checks[0].get('conclusion') == 'success')


def verify_ci(sha):
    req = urllib.request.Request(API.format(sha), headers={
        'Accept': 'application/vnd.github+json', 'User-Agent': 'InvestiTrack-AutoDeploy'})
    with urllib.request.urlopen(req, timeout=20) as response:
        payload = json.load(response)
    if not ci_passed(payload, sha):
        raise RuntimeError('Required GitHub Actions check investitrack-ci is not successful for this commit')


def health(service):
    container = run(COMPOSE + ['ps', '-q', service], capture=True).strip()
    if not container:
        raise RuntimeError('No container for ' + service)
    for _ in range(120):
        status = run(['docker', 'inspect', '--format',
                      '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}',
                      container], capture=True).strip()
        if status == 'healthy':
            return
        if status in ('unhealthy', 'exited', 'dead'):
            break
        time.sleep(3)
    raise RuntimeError('Service did not become healthy: ' + service)


def recreate(service):
    run(COMPOSE + ['up', '-d', '--no-deps', '--no-build', '--force-recreate', service])
    health(service)


def public_smoke():
    with urllib.request.urlopen(ORIGIN + '/', timeout=20) as response:
        if response.status != 200:
            raise RuntimeError('HTTPS public smoke check failed')


def deploy():
    env = os.environ.copy()
    env.update(PUBLIC_ORIGIN=ORIGIN, COMPOSE_PARALLEL_LIMIT='1', GIT_TERMINAL_PROMPT='0')
    os.environ.update(PUBLIC_ORIGIN=ORIGIN, COMPOSE_PARALLEL_LIMIT='1', GIT_TERMINAL_PROMPT='0')
    if (STATE / 'pending.json').exists():
        raise RuntimeError('Previous deployment was interrupted; inspect pending.json before retrying')
    if run(['git', 'branch', '--show-current'], capture=True).strip() != 'deploy/azure':
        raise RuntimeError('Production checkout is not on deploy/azure')
    if run(['git', 'status', '--porcelain', '--untracked-files=normal'], capture=True).strip():
        raise RuntimeError('Production checkout is not clean')
    run(['git', 'fetch', '--no-tags', 'origin', 'deploy/azure'], env=env)
    old = run(['git', 'rev-parse', 'HEAD'], capture=True).strip()
    target = run(['git', 'rev-parse', 'FETCH_HEAD'], capture=True).strip()
    if old == target:
        print('Already current:', old, flush=True)
        return
    run(['git', 'merge-base', '--is-ancestor', old, target])
    verify_ci(target)
    changed = run(['git', 'diff', '--no-renames', '--name-only', old, target], capture=True).splitlines()
    services = changed_services(changed)
    print('Validated candidate:', target, 'services:', ', '.join(services) or '(documentation only)', flush=True)
    if shutil.disk_usage(REPO).free < 8 * 1024**3:
        raise RuntimeError('Less than 8 GiB free disk space')
    if not services:
        run(['git', 'merge', '--ff-only', target])
        return

    old_images = {}
    with tempfile.TemporaryDirectory(prefix='build-', dir=STATE) as work:
        with tempfile.TemporaryFile() as archive:
            subprocess.run(['git', 'archive', target], cwd=REPO, stdout=archive, check=True)
            archive.seek(0)
            subprocess.run(['tar', '-xf', '-', '-C', work], stdin=archive, check=True)
        for service in services:
            context = str(Path(work) / SERVICES[service])
            image = BUILD_PREFIX + service + ':' + target[:12]
            args = ['docker', 'buildx', 'build', '--load', '--resource', 'memory=1800m',
                    '--resource', 'cpu-quota=100000', '--resource', 'cpu-period=100000', '-t', image]
            if service == 'frontend':
                args += ['--build-arg', 'VITE_DEMO_MODE=false', '--build-arg', 'VITE_API_URL=/api/v1']
            run(args + [context])
            old_images[service] = run(['docker', 'image', 'inspect', '--format', '{{.Id}}',
                                       IMAGE_PREFIX + service + ':latest'], capture=True).strip()
        journal = STATE / 'pending.json'
        journal.write_text(json.dumps({'old': old, 'target': target, 'images': old_images}) + '\n')
        os.chmod(journal, 0o600)
        try:
            for service in services:
                run(['docker', 'tag', BUILD_PREFIX + service + ':' + target[:12],
                     IMAGE_PREFIX + service + ':latest'])
                recreate(service)
            public_smoke()
            run(['git', 'merge', '--ff-only', target])
        except Exception:
            print('Deployment failed; attempting image rollback.', file=sys.stderr, flush=True)
            try:
                for service, image_id in old_images.items():
                    run(['docker', 'tag', image_id, IMAGE_PREFIX + service + ':latest'])
                    recreate(service)
                public_smoke()
            except Exception:
                print('Rollback failed; journal retained for manual recovery.', file=sys.stderr, flush=True)
                raise
            journal.unlink()
            raise
        journal.unlink()
    print('Deployment complete:', target, flush=True)


def main():
    if fcntl is None:
        raise RuntimeError('Automatic deployment requires POSIX file locking (fcntl).')
    STATE.mkdir(mode=0o700, parents=True, exist_ok=True)
    with (STATE / 'lock').open('w') as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            print('Another deployment is running; skipping.', flush=True)
            return
        deploy()


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        print('Automatic deployment stopped:', str(exc), file=sys.stderr, flush=True)
        sys.exit(1)
