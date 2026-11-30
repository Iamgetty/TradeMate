#define _GNU_SOURCE
#include <errno.h>
#include <linux/prctl.h>
#include <stdint.h>
#include <sys/prctl.h>
#include <sys/resource.h>
#include <unistd.h>

static int apply_limit(int resource, rlim_t value) {
  const struct rlimit limit = { .rlim_cur = value, .rlim_max = value };
  return setrlimit(resource, &limit);
}

int main(int argc, char **argv) {
  if (argc < 2) return 64;

  if (apply_limit(RLIMIT_CPU, 2) != 0 ||
      apply_limit(RLIMIT_NOFILE, 64) != 0 ||
      apply_limit(RLIMIT_FSIZE, 0) != 0 ||
      apply_limit(RLIMIT_CORE, 0) != 0 ||
      prctl(PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0) != 0 ||
      prctl(PR_SET_DUMPABLE, 0, 0, 0, 0) != 0) {
    return 70;
  }

  execv(argv[1], &argv[1]);
  return errno == ENOENT ? 127 : 126;
}
