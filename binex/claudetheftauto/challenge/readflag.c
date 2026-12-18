#include <stdio.h>

int main(void) {
  FILE *f = fopen("/flag", "r");
  if (f == NULL) return 1;
  char buf[512];
  size_t n = fread(buf, 1, sizeof(buf), f);
  if (n > 0) fwrite(buf, 1, n, stdout);
  fclose(f);
  return 0;
}
