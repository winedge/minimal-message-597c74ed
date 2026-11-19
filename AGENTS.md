<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Mint Twilio Voice access tokens with the Web Crypto API inside the server function rather than the Twilio Node SDK, because the server runs in an edge runtime.
- Store per-agent outbound caller-ID assignments in `public.outbound_did_agents` and enforce them in the authenticated originate-call server path, because UI filtering alone is not authorization.
