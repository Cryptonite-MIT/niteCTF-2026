#!/usr/bin/env bash

set -euo pipefail

if [ $# -lt 1 ]; then
    echo "Usage: $0 <source_file.c> [output_name]"
    exit 1
fi

SOURCE_FILE="$1"
FILENAME=$(basename -- "$SOURCE_FILE")
BASENAME="${FILENAME%.*}"

OUTPUT_FILE="${2:-$BASENAME}"

if ! command -v musl-gcc &> /dev/null; then
    echo "Error: musl-gcc not found."
    echo "Please install it using: yay -S musl"
    exit 1
fi

musl-gcc -Os -static -flto -s \
         -ffunction-sections -fdata-sections \
         -Wl,--gc-sections \
         -fno-ident -fno-asynchronous-unwind-tables \
         "$SOURCE_FILE" -o "$OUTPUT_FILE"

if command -v upx &> /dev/null; then
    upx --best --ultra-brute "$OUTPUT_FILE" > /dev/null
else
    echo "Note: upx not found. Use upx for more compression"
fi

file "$OUTPUT_FILE"
ls -lh "$OUTPUT_FILE"
