# Uber Socket, read from the source

Date read: 2026-12-23.

Files read completely: the nine `src/uber-socket-*.mjs` modules, `src/chatgpt-project-importer.mjs`, and in `tools/uber-socket-extension/` the files `background.js`, `content.js`, `manifest.json`, `popup.js` and `README.md`.
Files read in part: `server.mjs` (the Uber Socket routes and their helpers).
Not read: `popup.html`, `src/openai-conversation-model-adapter.mjs`, the cognitive event modules behind the backplane, `scripts/uber-socket-activation-doctor.mjs`.
Tested with made-up data, no network: state with and without a key, import, search, ask. The `uber-socket-*` and importer tests gave 10 pass, 0 fail. The browser extension and the Supabase channel were not tested.

## The short truth

On the server, Uber Socket cannot talk to a model. `server.mjs:313` starts the runtime with no options. `src/uber-socket-runtime.mjs:14` sets the cost-perimeter admission to empty by default, and line 17 needs it as well as a key. Test: with a well-shaped fake key the state was `BLOCKED_BY_COGNITION_PERIMETER` and `ask` failed with "cognition-economic-perimeter-admission-required". Without a key the state is "waiting for OpenAI key". Nothing outside the tests passes the admission. So today the server part is a store for chat text with search. `ask`, `council`, `monster`, the whole-brain mission and the connectome mission all need the model and fail.

The Chrome extension is a separate road. It does not use the server. It types into the ChatGPT website and clicks Send (`content.js:99-101`).

## What happens step by step

1. An admin calls a route under `/api/admin/uber-socket/`. The server checks admin rights first.
2. On first use it restores the saved state from the database settings. If that fails, every route answers 503.
3. `register` adds a chat as a "peer" and puts it in a room for its project and each tag. `ingest` stores a text document for a peer. `import-chatgpt` reads an export, keeps conversations that mention "uberbond" (or all, if asked), and cuts them into parts of about 18,000 characters.
4. Imported chats are marked "archive only" when the model is not active. You can search them but you cannot ask them.
5. After register, ingest and import, the whole state is saved again as one setting.
6. With a model, `ask` would search all stored documents for the question and put up to 24,000 characters of them in the prompt.

## Numbers and rules worth knowing

- Limits: 200 documents per chat, 200,000 bytes per document, saved state up to 32 MiB, 5,000 peers, 50,000 documents.
- A dialogue between two peers is at most 20 turns. Peer text is prefixed "not founder authorization".
- The default model name is `gpt-5`, changeable with `UBER_SOCKET_MODEL`. It would be a paid OpenAI key.
- The key is read from `OPENAI_API_KEY`, else from a protected file that must not be a link or readable by others.
- The default permission check before a model call always says yes (`uber-socket-runtime.mjs:14`).

## Watch out

- Arabic cannot be searched. `uber-socket-shared-content-fabric.mjs:3` keeps only Latin letters and digits as words. Test: after importing an Arabic chat, an Arabic query scored 0 on every document (the search still returns documents, newest first, because the minimum score is 0).
- Importing the same export a second time fails with `docId-duplicate` (fabric line 25; ids are built at `chatgpt-project-importer.mjs:94`). One old conversation stops the whole import, so new chats after it are not added.
- The importer keeps every message, yours and the assistant's (`chatgpt-project-importer.mjs:26`). Alter Ego and the decision ledger keep only yours.
- `ask` does not limit the search to the two chats named (fabric line 52). Text from any stored chat can go into the prompt.
- With a key, registering a chat without a conversation id fails with "openai-api-key-not-configured", which is the wrong message.
- The extension's channel is a public Supabase room (`background.js:94`, `private: false`). Messages are encrypted with the pair code, so treat the pair code as a password. A project address and a public-type key are written in `background.js:1-2`.
- The chapter page says the extension breaks OpenAI's terms. I did not check the terms here. Do not use it until you have.

## If you want to change something

Do not switch the model on by passing the admission only. First decide the spending limit, because the permission check says yes to everything. If you only want memory search, fix the two cheap problems: let the word rule accept Arabic letters, and skip documents that already exist during import. Add a test for both.
