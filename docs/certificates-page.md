# Certificates page

The page keeps everything it always did and adds a summary and two visual cues.

- **At a glance (new).** Four cards above the authority card: requests waiting for a decision, certificates issued from here, certificates inside the warning window (the controller's `warn_days`, 30 by default), and expired ones. The first card turns amber when something waits, the last turns red when something has expired. A card whose request failed is left out.
- **Days left (new).** Each issued certificate has a bar. A full bar is a year or more left. The colour follows the warning window: green, amber inside it, red once expired (the bar is then empty).
- **Requests by state (new).** The request list has All / Pending / Approved / Denied buttons with a count each. Waiting requests are listed first and oldest first, so a new request joins below the ones already there and the rows do not move under a click. The rest follow, newest first.
- **Approve asks first (new).** It names the request and the names and addresses on the certificate, and approves exactly that request even if others arrive meanwhile. Deny still acts at once.
- **One expiry rule.** Whether a certificate has expired comes from `not_after` (the controller rounds `days_left` toward zero, so one that ran out an hour ago says 0). Without a readable `not_after`, `days_left` below zero means expired; with neither, the page says "can't tell". The cards, badge, bar and counts all use this rule.

There is no expiry for the authority itself in the API, so the page does not draw one.

Unchanged: create the authority, fingerprint, the name-limits warning, trust downloads for each kind of device, trusting the authority on nodes, issuing and reissuing service certificates, Approve and Deny (operators) with the error alert, and Replace the authority.
