# Certificates page

The page keeps everything it always did and adds a summary and two visual cues.

- **At a glance (new).** Four cards above the authority card: requests waiting for a decision, certificates issued from here, certificates inside the warning window (the controller's `warn_days`, 30 by default), and expired ones. The first card turns amber when something waits, the last turns red when something has expired. A card whose request failed is left out.
- **Days left (new).** Each issued certificate has a bar. A full bar is a year or more left. The colour follows the warning window: green, amber inside it, red once expired (the bar is then empty).
- **Requests by state (new).** The request list has All / Pending / Approved / Denied buttons with a count each. Waiting requests are listed first, then the rest newest first.

There is no expiry for the authority itself in the API, so the page does not draw one.

Unchanged: create the authority, fingerprint, the name-limits warning, trust downloads for each kind of device, trusting the authority on nodes, issuing and reissuing service certificates, Approve and Deny (operators) with the error alert, and Replace the authority.
