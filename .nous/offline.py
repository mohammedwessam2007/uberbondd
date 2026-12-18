"""Run native suites on Linux with inherited socket restrictions."""

import ctypes as c
import errno
import os
import subprocess
import sys
import tempfile


def isolate():
    lib = c.CDLL("libseccomp.so.2")
    lib.seccomp_init.restype = c.c_void_p
    ctx = c.c_void_p(lib.seccomp_init(0x7FFF0000))
    if not ctx:
        raise RuntimeError("cannot create network filter")
    for name in (b"socket", b"connect", b"io_uring_setup", b"socketcall"):
        code = lib.seccomp_syscall_resolve_name(name)
        if code >= 0 and lib.seccomp_rule_add(ctx, 0x50000 | errno.EPERM, code, 0):
            raise RuntimeError("filter failed")
    if lib.seccomp_load(ctx):
        raise RuntimeError("cannot enforce offline mode")
    lib.seccomp_release(ctx)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as home:
        isolate()
        sys.exit(
            subprocess.call(
                sys.argv[1:],
                env={
                    "PATH": os.environ["PATH"],
                    "HOME": home,
                    "CI": "1",
                    "npm_config_offline": "true",
                },
            )
        )
