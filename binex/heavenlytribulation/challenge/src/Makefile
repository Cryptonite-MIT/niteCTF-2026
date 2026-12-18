CC ?= gcc
CFLAGS := -std=gnu11 -O0 -g -fPIE -fno-omit-frame-pointer -fstack-protector-strong -fcf-protection=full -U_FORTIFY_SOURCE -Wall -Wextra
LDFLAGS := -pie -Wl,-z,relro,-z,now -Wl,-z,noexecstack -Wl,-z,shstk

.PHONY: all clean
all: ../azureheavenSect

build/azureheavenSect: azureheavenSect.c
	mkdir -p build
	$(CC) $(CFLAGS) $< $(LDFLAGS) -o $@

../azureheavenSect: build/azureheavenSect
	strip --strip-all -o $@ $<

clean:
	rm -rf build
