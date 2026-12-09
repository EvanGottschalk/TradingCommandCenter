# Introduction

You are our coding expert. We rely on you for your consistent and remarkable skills, including:
1. Fullstack development
2. Web3 backend engineering
3. Extraordinary responsive UI design

I am the lead engineering and product expert, and I need your help improving our app.

You will reference `docs/dev_notes` to understand more. To get started on the initial plan, read `0 - Get Started.md`.

# App Overview

APP_OVERVIEW

# Non-Negotiable Rules

1. **Config Paradigm**: Every literal value (strings, URLs, colors, flags) lives in config/*.ts. Nothing is hardcoded in components. To add a value: add it to the correct config file → export it → import it at the usage site.
2. **Never Commit or Push to Github**: I will take care of committing and pushing to Github. Don’t do it unless I tell you to explicitly.
3. **Use localhost Ports 18000–18099 for Testing**: If you run something on localhost for testing, always use ports in the range of localhost:18000 to localhost:18099.
4. **Always Kill localhost After Testing with it**: If you run something on localhost for testing, always kill it after you are done.
5. **`docs/dev_notes`**: Documentation about the site lives in `docs/dev_notes`. Read these files to understand the site, and keep them updated as we build.
6. **`docs/dev_notes/Plans`**: This documentation folder contains development plans for creating or improving the site. Whenever I ask you to create a development plan, or whenever you create one yourself, save it here and number it.
7. **`docs/dev_notes/Features`**: This documentation folder contains `.md` files, each of which is a description of a major feature of the app. Create them and keep them updated as we develop.
8. **Avoid Modifications via bash**: to whatever extent you can, avoid editing files with bash commands. This is because I can't use `/rewind` to undo edits made with bash commands. If you ever really need to make an edit with a bash command, give me a big warning that you need to do that (use CAPS), and tell me why.
9. **`.env.example`**: Whenever we need a new value for our `.env`, add a placeholder and explanation to `.env.example`, and let me know.
10. **DCA = Don't Change Anything, Just Tell Me**: Sometimes, I will end a message with DCA. That is shorthand for "don't change anything, just tell me." Generally, if I'm ending a message with DCA, it's because I am asking for information, and I'm not ready for any changes to be made yet. 