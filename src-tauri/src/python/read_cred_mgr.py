import base64, ctypes, ctypes.wintypes, json, os, sys

CRED_TYPE_GENERIC = 1
LEGACY_TARGET = "gemini:antigravity"
UNIFIED_TARGET = "gemini:antigravity-unified"


def unified_flag_path():
    return os.path.join(os.path.expanduser("~"), ".gemini", "antigravity-unified-session")


def select_targets(unified_active, read_all=False):
    if read_all:
        return [UNIFIED_TARGET, LEGACY_TARGET] if unified_active else [LEGACY_TARGET, UNIFIED_TARGET]
    return [UNIFIED_TARGET] if unified_active else [LEGACY_TARGET]


def id_token_claim_email(id_token):
    try:
        parts = id_token.split(".")
        if len(parts) < 2:
            return None
        pad = parts[1] + "=" * (-len(parts[1]) % 4)
        claims = json.loads(base64.urlsafe_b64decode(pad.encode("ascii")).decode("utf-8"))
        em = claims.get("email")
        return em if isinstance(em, str) and em.strip() else None
    except Exception:
        return None


def parse_cred_blob(blob_bytes, last_written, is_unified_target=False):
    data = json.loads(blob_bytes.decode("utf-8"))
    tok = data.get("token", {})
    if not isinstance(tok, dict):
        tok = {}
    unified = data.get("unified")
    is_unified = bool(unified) if isinstance(unified, bool) else bool(is_unified_target)
    res = {
        "antigravityUnifiedStateSync.oauthToken": tok.get("access_token", ""),
        "antigravity.refreshToken": tok.get("refresh_token", ""),
        "antigravity.credentialManagerVersion": "2",
        "antigravity.authMethod": data.get("auth_method", "consumer"),
        "antigravity.unified": is_unified,
        "_mtime": (last_written - 116444736000000000) / 10000000.0 if last_written else 0,
    }
    id_tok = data.get("id_token")
    email = None
    if id_tok and isinstance(id_tok, str):
        res["antigravity.idToken"] = id_tok
        email = id_token_claim_email(id_tok)
    if not email:
        raw_email = data.get("id_token_email")
        if isinstance(raw_email, str) and raw_email.strip():
            email = raw_email.strip()
    if email:
        res["antigravityUnifiedStateSync.userStatus"] = json.dumps({"userInfo": {"email": email}})
    return res


def read_target(adv, CREDENTIAL, target):
    pcred = ctypes.POINTER(CREDENTIAL)()
    if not adv.CredReadW(target, CRED_TYPE_GENERIC, 0, ctypes.byref(pcred)):
        return None
    cred = pcred.contents
    blob = bytes(cred.CredentialBlob[:cred.CredentialBlobSize])
    last_written = (cred.LastWritten.dwHighDateTime << 32) | cred.LastWritten.dwLowDateTime
    adv.CredFree(pcred)
    return parse_cred_blob(blob, last_written, target == UNIFIED_TARGET)


def main():
    class FILETIME(ctypes.Structure):
        _fields_ = [("dwLowDateTime", ctypes.wintypes.DWORD), ("dwHighDateTime", ctypes.wintypes.DWORD)]

    class CREDENTIAL_ATTRIBUTE(ctypes.Structure):
        _fields_ = [("Keyword", ctypes.c_wchar_p), ("Flags", ctypes.wintypes.DWORD), ("ValueSize", ctypes.wintypes.DWORD), ("Value", ctypes.c_char_p)]

    class CREDENTIAL(ctypes.Structure):
        _fields_ = [("Flags", ctypes.wintypes.DWORD), ("Type", ctypes.wintypes.DWORD), ("TargetName", ctypes.c_wchar_p), ("Comment", ctypes.c_wchar_p), ("LastWritten", FILETIME), ("CredentialBlobSize", ctypes.wintypes.DWORD), ("CredentialBlob", ctypes.POINTER(ctypes.c_ubyte)), ("Persist", ctypes.wintypes.DWORD), ("AttributeCount", ctypes.wintypes.DWORD), ("Attributes", ctypes.POINTER(CREDENTIAL_ATTRIBUTE)), ("TargetAlias", ctypes.c_wchar_p), ("UserName", ctypes.c_wchar_p)]

    adv = ctypes.WinDLL("advapi32")
    adv.CredReadW.restype = ctypes.wintypes.BOOL
    adv.CredReadW.argtypes = [ctypes.c_wchar_p, ctypes.wintypes.DWORD, ctypes.wintypes.DWORD, ctypes.POINTER(ctypes.POINTER(CREDENTIAL))]
    adv.CredFree.argtypes = [ctypes.c_void_p]

    read_all = "--all" in sys.argv[1:]
    unified_active = os.path.exists(unified_flag_path())
    targets = select_targets(unified_active, read_all=read_all)

    results = []
    for target in targets:
        try:
            item = read_target(adv, CREDENTIAL, target)
        except Exception as e:
            if not read_all:
                print(json.dumps({"error": str(e)}))
                sys.exit(0)
            continue
        if item and isinstance(item.get("antigravityUnifiedStateSync.oauthToken"), str) and item["antigravityUnifiedStateSync.oauthToken"].strip():
            results.append(item)

    if read_all:
        print(json.dumps(results))
    else:
        print(json.dumps(results[0] if results else {}))


if __name__ == "__main__":
    main()
