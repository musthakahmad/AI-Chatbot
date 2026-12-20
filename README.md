# Chatbot Container — Zuno

A mobile-first AI study buddy with two ways to deploy the same frontend: a Vercel serverless version and a Docker version backed by FastAPI. Both stream replies from Groq. The browser sends conversation context on each request and keeps recent chat history locally on that device.

## Folder structure

```text
chatbot-container/
├── api/
│   └── chat.js               # Vercel streaming function
├── public/
│   ├── icons/icon.svg         # Install icon
│   ├── app.js                 # Shared chat UI and settings
│   ├── index.html             # App shell
│   ├── manifest.json          # PWA metadata
│   ├── style.css              # Mobile-first design
│   └── sw.js                  # App shell cache
├── .dockerignore
├── .env.example
├── .gitignore
├── Dockerfile
├── docker-compose.yml         # Optional MongoDB example
├── main.py                   # FastAPI backend
├── requirements.txt
├── vercel.json
└── README.md
```

## Features

- Phone-first, full-height layout with safe-area padding and a keyboard-friendly fixed composer.
- User and assistant chat bubbles, auto-scroll, typing indicator, streaming output, and useful error messages.
- System prompt, creativity/temperature, and maximum token controls.
- Clear chat, local conversation history, and full conversation context on each API call.
- Dark theme follows your device setting on first visit; use the moon/sun button to override it.
- PWA manifest and service worker for installing the app. The app shell can load offline; sending chat still requires internet.
- API key is read by the backend from `GROQ_API_KEY`. It is not included in source or image.

The default model is `openai/gpt-oss-20b`. Groq updates available model IDs and account limits over time; check the [Groq supported models](https://console.groq.com/docs/models) page if a model becomes unavailable. Some Groq plans can change model access and rate limits.

## Get a Groq API key

Create a key in the [Groq Console](https://console.groq.com/keys). Keep it private. The frontend never receives it.

## Run the Docker version locally

Install Docker Desktop, open a terminal in the project folder, then run:

```powershell
docker build -t chatbot-container .
docker run --rm -p 8000:8000 -e GROQ_API_KEY="your_real_key_here" chatbot-container
```

The app is at [http://localhost:8000](http://localhost:8000). Supply the API key in your terminal command or an environment file; never paste a real key into source files.

Useful container commands (run in another terminal):

```powershell
docker ps
docker logs -f <container_id>
docker exec -it <container_id> sh
```

Stop the first terminal with Ctrl+C. To build and start via Compose, copy `.env.example` to `.env`, replace the example value with your Groq key, then run `docker compose up --build`. The Compose MongoDB service and named volume are optional and commented out. The current starter stores chat history in the browser and does not connect to MongoDB.

### Test on a phone over Wi-Fi

1. Connect your phone and laptop to the same Wi-Fi network.
2. Find the laptop's local IPv4 address with `ipconfig` on Windows (look for the Wi-Fi adapter's IPv4 Address).
3. Keep the container running and open `http://YOUR_LAPTOP_IP:8000` on your phone, for example `http://192.168.1.25:8000`.
4. If it does not load, allow Docker Desktop/Python through the laptop firewall for private networks and confirm port 8000 is not already in use.

For phone testing, do not bind only to `127.0.0.1`; the Docker command above publishes the port on the host interfaces.

## Deploy the Vercel version

1. Push this folder to a GitHub repository. Make sure `.env` is not committed; `.gitignore` excludes it.
2. In Vercel, choose **Add New → Project**, import the repository, and leave the root directory at the repository root.
3. In the project settings, add `GROQ_API_KEY` under **Environment Variables** for the environments you use.
4. Deploy, then open the generated Vercel URL. Redeploy after changing environment variables.

Vercel serves the frontend from `public/` and runs `api/chat.js` for `/api/chat`. Streaming starts as soon as Groq generates content; platform plan limits still apply.

## Push the Docker image to Docker Hub

Replace `YOUR_DOCKERHUB_NAME` with your Docker Hub username and choose a version tag:

```powershell
docker login
docker build -t YOUR_DOCKERHUB_NAME/chatbot-container:1.0.0 .
docker push YOUR_DOCKERHUB_NAME/chatbot-container:1.0.0
```

To use the published image on another machine:

```powershell
docker run --rm -p 8000:8000 -e GROQ_API_KEY="your_real_key_here" YOUR_DOCKERHUB_NAME/chatbot-container:1.0.0
```

## Common errors

- **Missing API key / 500:** Set `GROQ_API_KEY` in the environment where the backend runs. In Vercel, redeploy after adding it. In Docker, pass `-e GROQ_API_KEY=...` or use Compose with `.env`.
- **429 rate limit:** Wait and try again, reduce request frequency, or check the current limits on your Groq account.
- **401/403 from Groq:** Check that the key is valid and has access to the configured model.
- **CORS:** The provided frontend and API share the same origin, so CORS is not required. If you host the frontend separately, configure a narrow allowlist in FastAPI and the corresponding API host; do not expose the Groq key in browser code.
- **Port 8000 is busy:** Change the host side of the mapping, e.g. `-p 8080:8000`, then visit port 8080.
- **Phone cannot connect:** Confirm same Wi-Fi, correct laptop IPv4, firewall access, and port mapping.
- **PWA install prompt missing:** Install prompts vary by browser. Serve the app over HTTPS (Vercel does this automatically) or use localhost; visit the browser menu and choose **Add to Home Screen**. The Docker LAN URL is plain HTTP and may not qualify for service-worker install in every browser.
- **No response while offline:** The service worker caches the app shell only. Groq replies need internet access.

## Screenshot

<!-- Replace this placeholder with a screenshot after running the app. -->
![Chatbot Container screenshot placeholder](docs/screenshot-placeholder.png)

## License

Use and adapt this starter project for your own learning and deployments.
