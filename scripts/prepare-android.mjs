import { copyFile } from 'node:fs/promises'

const root = new URL('../src-tauri/', import.meta.url)
await copyFile(
  new URL('android/MainActivity.kt', root),
  new URL('gen/android/app/src/main/java/io/github/nasus20202/keebswiper/MainActivity.kt', root),
)
