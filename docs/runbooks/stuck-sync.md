# Runbook: a match is stuck mid-sync

Symptoms: the scorer's phone shows unsynced events; viewers see an old score; System health shows a refused ball or a score behind.

1. Ask the scorer to keep the app open on a working connection. Do not clear the browser data — the outbox holds the unsynced balls.
2. Open **Admin → Matches** and paste the link of the match (or open it from **System health**). Look at "Refused in the last 30 days":
   - **Another phone is the scoring phone:** the scorer can tap **Take over** on their own phone. If that fails, tap **Free the scoring phone** and ask them to open scoring again. Balls the old phone never sent are not added.
   - **The phone and the server hold different balls:** the match was scored on two phones. The scorer chooses **Use the server's scoring** in the sync details, or carries on from the other phone.
   - **The scoring rules refused a ball:** the engine rejected an event. This is a bug: capture the event list and add a golden test (`golden-test` skill).
   - **The server failed:** see the `submit-events` logs in Supabase (Edge Functions → Logs). The phone keeps trying by itself.
   - Nothing listed: the balls never reached the server. Check the phone's signal and that the scorer is signed in.
3. Tap **Check the score**. If it is behind or wrong, tap **Rebuild the score**. This changes the score shown, never a ball.
4. "Entry N can't be replayed" means the stored events and the engine disagree: file a bug with the match ID. Nothing is written.

## Something was scored wrong

1. The scorer can correct it: tap the ball in **Scorecard → Overs**, or **Change the toss** / **Swap a player** on the match page.
2. If they can't, ask them to tap **Get help** on the match page and say what is wrong. System health lists the request under "Asked for help".
3. Open the match in **Admin → Matches**, check the facts with both teams, write the reason (everyone will see it) and tap **Start fixing**.
4. Wait until the scorer's phone shows "✓ Synced", then take over scoring and correct the ball. Check the score.
5. Tap **Finish and give it back**. The scorer's phone picks up the corrected score.
