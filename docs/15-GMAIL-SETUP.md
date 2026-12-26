# Connecting Gmail (read only)

The Clerk can read your email and turn hearing notices and requests into diary entries and tasks for you to approve. It cannot send, delete or change email.

## One-time setup
1. Go to https://console.cloud.google.com and create a project called "Coram".
2. APIs & Services → Library → enable **Gmail API**.
3. APIs & Services → OAuth consent screen: user type **External**, publishing status **Testing**. Add your email (and your father's) under **Test users**.
4. Add the scope `https://www.googleapis.com/auth/gmail.readonly`.
5. Credentials → Create credentials → **OAuth client ID** → **Web application**. Under **Authorised JavaScript origins** add your app's address (for example `https://your-app.vercel.app`, no trailing slash). No redirect URI is needed.
6. In Vercel, set `NEXT_PUBLIC_GOOGLE_CLIENT_ID` to the client ID and redeploy. Do not use the client secret anywhere.

## Using it
In the Clerk tap **+**, then **Connect Gmail**. Google warns that the app is unverified; that is expected in Testing mode. Then ask "Check my email for court dates".

The connection lasts about an hour and is kept only in that browser tab, so you reconnect with one tap. Nothing from Google is stored on the server. Email text is sent to the AI provider to be read.

## Not included
Reading email while the app is closed would need Google tokens stored on the server and a scheduled job. In Testing mode those tokens expire every 7 days.
