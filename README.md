# AgentPay Travel — Vercel Static Demo (`agentpay-versel`)

Pure **HTML5 + CSS3 + Vanilla JavaScript** deployment package for **PS-02 · AI Agents with Onchain Wallets**, designed for instant 1-click deployment on **Vercel**.

## Features Included
- **4-Box Home Screen**: AI Chat, Weather, Rooms / Hotels, Flights / Tickets.
- **4-Tab Focused Sidebar**: AI Chat, Payment Limits, Approvals, Transaction Logs.
- **Live Open-Meteo Weather API**: Real today & tomorrow temperatures fetched directly from the browser after ₹2 payment check.
- **In-Chat Booking Pop-Ups**: Step 1 Flight selection → Confirmation / Human Approval pop-up → Step 2 Room selection → Confirmation pop-up.
- **Hybrid Blockchain Engine**:
  - Connects to **Ethereum Sepolia + MetaMask** (`window.ethereum`) when you configure your deployed `AgentWallet.sol` address in **Settings**.
  - Runs an **In-Browser Guardrail Engine** automatically when judges open the URL without MetaMask so every test case and workflow works immediately.
- **Optional Groq LLM**: Paste a `GROQ_API_KEY` in **Settings** (`sessionStorage`-only) or use the built-in Travel Planner.

## Deploy to Vercel

### Option 1: Vercel CLI
```bash
cd "d:\Travel Ticket-Blockchain\agentpay-versel"
npx vercel --prod
```

### Option 2: Vercel Dashboard (No CLI)
1. Go to [vercel.com/new](https://vercel.com/new) (or drag & drop the `agentpay-versel` folder into Vercel).
2. Framework Preset: **Other** (Static HTML/CSS/JS).
3. Deploy — share the live `https://*.vercel.app` link with judges!
