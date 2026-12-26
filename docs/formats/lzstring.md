# LZString (`lzstring-json`, `lzstring-sugarcube`)

Base64 text compressed with [lz-string](https://github.com/pieroxy/lz-string). A wrapper around
another format.

## Detection

The whole file (surrounding whitespace aside) is Base64 that LZString decompresses to well-formed
text another format recognises. Confidence is the payload's plus 5.

## Two variants

Both decompress the same way; they differ in the final characters.

| Variant       | Encoding                                            | Seen in                |
| ------------- | --------------------------------------------------- | ---------------------- |
| LZString 1.3  | Base64 of the 16-bit `compress()` words, big-endian | SugarCube up to 2.36.1 |
| LZString 1.4+ | `compressToBase64()`                                | SugarCube 2.37         |

Evidence: `src/vendor/lz-string.min.js` at SugarCube tags `v2.31.0`, `v2.34.0` and `v2.36.1` is
lz-string 1.3.3; `vendor/lz-string.min.js` in 2.37 is 1.5.0.

## Saving

Unmodified files keep their bytes. Edited files are compressed with the variant the original used,
keeping surrounding whitespace.

## Limits

- Only the Base64 form. LZString's UTF-16 and URI-safe forms are not recognised.
- Untested with games other than SugarCube ones.
