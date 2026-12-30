"""Check the VTT checkout used by the browser tests."""
import json


def require_module_api(host):
    """Refuse a host whose module API this package was not written for."""
    version = json.loads((host / 'gravewright/modules/contracts/frontend.json').read_text(encoding='utf-8'))['version']
    if version.split('.')[:2] != ['1', '0']:
        raise SystemExit(f'This system needs module API 1.0 (Gravewright 0.6.0 or newer); {host} has {version}.')
    return host
