import re

SECRET_HEADER_NAMES = {
    "authorization",
    "apikey",
    "api-key",
    "api_key",
    "x-api-key",
    "x-api-token",
    "access_token",
    "refresh_token",
    "password",
    "secret",
}
MASK = "********"
_DROP_KEYS = {"traceback", "traceback_tail", "stack", "stacktrace"}
_SECRET_ASSIGNMENT = re.compile(
    r"(?i)\b(bearer|token|apikey|api-key|api_key|authorization)\s*[:=]\s*\S+"
)


def _compact(name: str) -> str:
    return name.lower().replace("-", "_")


def is_secret_name(name: str) -> bool:
    return _compact(name) in {_compact(item) for item in SECRET_HEADER_NAMES}


def redact_text(value: str) -> str:
    return _SECRET_ASSIGNMENT.sub(lambda match: f"{match.group(1)}={MASK}", value)[:2000]


def redact_data(value):
    if isinstance(value, dict):
        cleaned = {}
        for key, item in value.items():
            if _compact(str(key)) in _DROP_KEYS:
                continue
            if is_secret_name(str(key)):
                cleaned[key] = MASK if item not in (None, "") else item
            else:
                cleaned[key] = redact_data(item)
        return cleaned
    if isinstance(value, list):
        return [redact_data(item) for item in value[:50]]
    if isinstance(value, str):
        return redact_text(value)
    return value


def mask_headers(headers):
    if not isinstance(headers, dict):
        return headers
    masked = {}
    for key, value in headers.items():
        if is_secret_name(str(key)) and value not in (None, ""):
            masked[key] = MASK
        else:
            masked[key] = value
    return masked


def secrets_configured(headers) -> bool:
    if not isinstance(headers, dict):
        return False
    return any(is_secret_name(str(key)) and value not in (None, "") for key, value in headers.items())


def merge_headers(existing, incoming):
    if not isinstance(incoming, dict):
        return existing
    merged = dict(existing or {})
    for key, value in incoming.items():
        if is_secret_name(str(key)) and (value in (None, "", MASK) or not str(value).strip()):
            continue
        merged[key] = value
    return merged
