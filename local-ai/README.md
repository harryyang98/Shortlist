# Connect your own local model

AI starts off. You supply the model and run the server on the same computer as Shortlist. Shortlist uses local chat completions for every model, including Qwen. No Shortlist helper, source checkout, Node.js or cloud account is required.

## Start a server

- **Ollama** — Install [Ollama](https://ollama.com/download), add a local chat model in Ollama and leave it running on port 11434. Shortlist checks model metadata and excludes known cloud and embedding models.
- **llama.cpp** — Get [llama.cpp](https://github.com/ggml-org/llama.cpp/releases) for your computer and a compatible GGUF instruction model from a trusted source. Extract the runtime, open PowerShell in the folder containing llama-server.exe and run the following command with your own model path.

```powershell
.\llama-server.exe -m "C:\Models\your-model.gguf" --host 127.0.0.1 --port 8080 -c 8192 --parallel 1
```

Keep the server running while using AI. After restarting your computer, start the server again. If you previously used the old helper, supply your existing chat GGUF file here. The separate BGE file is no longer used.

## Choose and verify the model

1. Open **Profile → AI settings → Find models**. Shortlist checks both local servers. You can still choose the engine manually.
2. Select **Use model** next to the model you want. Selecting a result fills in the engine and model. It only takes effect after saving.
3. Choose **Test model**. It sends a fictional question and one sample answer to check structured output. It sends no personal documents.
4. Choose **Save AI settings**. To disconnect, choose **Off · rules only** and save.

### Browse for GGUF

Choose **Browse for GGUF** to check a file you already have. Shortlist reads the header locally. It does not upload the file or scan other folders. On Windows an exact file path match identifies a model already served by llama.cpp. Otherwise check the list for an alias, or use the displayed PowerShell command in the llama-server folder. Stop any existing server on the same port before restarting it. Browsers hide the full path, so use the path on your computer. Choose **Find models** again once the server is ready. A GGUF header alone cannot confirm chat compatibility.

### Saved choices

Windows remembers your engine and model ID in your private desktop folder. Some servers use the model file path as the ID. Writing preferences last for this window. Private web settings expire on sign-out or reload. Demo settings stay in the browser.

If a model is missing, check the server and port, then test again. Use a trusted loopback server that permits requests from the app and supports structured JSON chat completions. Avoid cloud proxies. The Windows app uses port 8080 for llama.cpp. For self-hosted web installations, match the port to SHORTLIST_LLAMA_PORT.

**Analyze requirements** sends the posting, resume and saved Profile skills and achievements to the selected server. The model compares evidence directly. Resume and cover letter drafting use selected evidence and relevant job details. Review each source and suggestion before accepting. Save the edited document separately.
