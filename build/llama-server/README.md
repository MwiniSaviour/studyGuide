# Bundled llama-server

Place the pinned llama.cpp server here before packaging:

- `build/llama-server/win32-x64/llama-server.exe` and its DLLs
- `build/llama-server/darwin-arm64/llama-server`
- `build/llama-server/darwin-x64/llama-server`
- `build/llama-server/linux-x64/llama-server` and its libraries

The release build pins one llama.cpp release and copies the matching official
asset into the directory above. The app resolves it from `process.resourcesPath`
at runtime.