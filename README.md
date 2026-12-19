# My Scratchboard

A [Raycast](https://www.raycast.com) extension for working with your scratchpad notes without leaving the keyboard. It runs on macOS and Windows.

## Commands

| Command | What it does |
| --- | --- |
| **Search Notes** | List and search notes with a preview of each one. Open a note in the browser, edit or rename it, copy its body, link, or share link, or delete it. |
| **Create Note** | Create a note with a title, a Markdown body, and tags. |
| **Saved Searches** | Browse the scratchpad's saved searches (views) and show their notes in Raycast or open them in the browser. |
| **Quick Add** | Create a note straight from the Raycast search bar: type the command, then the note text. |

## Setup

The extension talks to a scratchpad server over its HTTP API. Set it up in the extension's preferences:

- **Scratchpad URL**: where the server responds. The default is the hosted deploy; change it to `http://127.0.0.1:7777` to use a local server.
- **Token**: the server's `PAD_TOKEN`, sent as a bearer token. It is required when the server is public.

## Development

```sh
npm install
npm run dev     # run the extension in Raycast in development mode
npm run build   # build it
npm run lint    # lint it (npm run fix-lint to fix)
```

## License

MIT
