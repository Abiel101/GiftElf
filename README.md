# Gift Elf

Gift Elf is a family Christmas wish-list app built with React, TypeScript, Vite, Tailwind CSS v4, shadcn/ui components, and Supabase. It keeps the original holiday palette and animated tree intro while family members share wish lists, secretly claim gifts, and coordinate team-ups.

## Supabase setup

1. Create a Supabase project.
2. In the Supabase SQL Editor, run the files in [`supabase/migrations`](./supabase/migrations) in filename order. For an existing project, run all migrations that have not yet been applied, including `20261210000000_gift_amazon_images.sql`, before using the updated app.
3. Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` from the project's API settings. `VITE_SUPABASE_ANON_KEY` is also supported for older projects. These are browser-safe project values; never put a `service_role` key in the app.
4. Enable email/password authentication in Supabase. If email confirmation is on, new users need to confirm before signing in.
5. Deploy the Supabase Edge Functions used by the app: `supabase functions deploy link-preview`, `supabase functions deploy amazon-link`, and `supabase functions deploy store-gift-image`. Keep Supabase's server-side `SUPABASE_SERVICE_ROLE_KEY` secret out of the frontend.

The migration creates yearly families, family membership and pending invite records, shared profiles, private birth years, wish-list gifts, secret claims, and team-ups. Birth years are private and age sharing is opt-in; shared ages are generalized (ages 21–24 appear as “Older than 20, younger than 25,” and other ages are shown by decade). It enables row-level security on every table. Gift owners cannot read claims or team-up records for their own gifts; claims and team-ups are made through server-side database functions. Family invite codes expire at the end of their family year. Supabase Realtime updates family membership, wish lists, claims, and team-ups while respecting the same owner-privacy policies.

The app supports email/password and Google sign-in. To enable Google OAuth:

1. In Google Cloud, create a Web OAuth client and add
   `https://<project-ref>.supabase.co/auth/v1/callback` as an authorized
   redirect URI.
2. In Supabase, open **Authentication → Sign In / Providers → Google**, enable
   Google, and enter the OAuth client ID and secret. Keep the secret in
   Supabase; do not add it to `.env.local` or the frontend.
3. In **Authentication → URL Configuration**, set the Site URL to your
   deployed app's HTTPS URL. Add that URL to the Redirect URLs list, along
   with `http://localhost:5173/**` for local development.

Google sign-in returns to the origin where the app was opened. To sign in on a
phone away from your home network, deploy the app to a public HTTPS address (or
use a temporary HTTPS tunnel for testing), add that address to the Supabase
Redirect URLs list, and open the same address on the phone. Add each new tunnel
address when it changes. `localhost` refers to the device itself, so a phone
cannot use `localhost:5173` to reach a server running on your computer. If the
app's address is not allowed, Supabase may fall back to its Site URL, which can
send users to localhost if that is still configured there. The Google Cloud
redirect URI remains the Supabase callback from step 1, not the app URL.

When new-user sign-ups are enabled in Supabase, a user's first Google sign-in
creates their account automatically. The migration's `on_auth_user_created`
trigger also creates their GiftElf profile and private profile, so they can
continue without completing a separate email sign-up.

Family owners manage invitations in the Family page's settings sheet. Only
owners can retrieve the invite code, copy its link, regenerate it, or set its
expiration date (up to December 31 of the family year, in UTC). Regeneration
immediately invalidates the old link, QR code, and typed code. Invite links are
reusable, so anyone who receives one can still forward it until it expires or
is regenerated. The owner can delete a family only while they are its
sole member; deletion also removes that family's gifts and invitations. To
join, enter the invite code manually or scan its QR code from the Family page.
Camera scanning requires camera permission and a secure context (HTTPS, or
localhost for development). Invite and email confirmation redirect URLs must be
allowed in Supabase URL Configuration.

Each user can choose an account-saved app theme in their profile, including
Cyberpunk. The Tree page always shows the selected family's shared theme;
elsewhere, the personal theme applies unless "Match family" is selected.
Family owners can preview preset tree themes or generate new coordinated
palettes in Family settings. Apply a generated palette immediately and save it
later if you like it, or save up to five custom themes per family for reuse.
Applied themes are shared with everyone in that family. An applied unsaved theme
remains active until another theme is applied; it must be saved to keep it in
the library. Deleting an applied saved theme returns the tree to its previously
selected preset.
Use the bottom-right menu to open Tree, Family, and account settings or switch
families. On mobile, swipe the tree left or right to switch families; the menu
also provides a non-swipe option.

New family names can contain up to 24 characters; existing longer names are
preserved. Profile settings support an optional JPEG, PNG, or WebP photo up to
5 MB. Photos are center-cropped and resized before saving, and are visible to
people who can view the user's shared profile. Remove the photo and save the
profile to return to the ornament icon.

Lists belong to a person within one family. Start the selected family's yearly
list without naming it, then add items; additional named lists are also available.
On compatible Android browsers, installing Gift Elf as a PWA enables receiving
shared links and text from the device share sheet. Paste shared text in the
product-link field on other platforms; native iOS share-sheet support would
require an iOS Share Extension target and app-to-extension data handoff.
Other family members can see lists and claim gifts without revealing claims to
the owner. The claimant can confirm an individual purchase with an HTTPS proof
link; completed team-ups also count as purchased. These are self-confirmations,
not independent verification. Anonymous presents on the tree represent confirmed
purchases the viewer can see, so counts may differ between family members.
Individual proof links are visible to family members other than the gift owner;
team-up proof links remain visible only to invitees. Link privacy also depends on
the site hosting the proof. Existing gifts are moved into a default "Wish list"
by the migration.
Parents can add children to a specific family from its member roster and manage
separate lists for each child. Children do not have sign-in accounts; the
parent cannot see claims or team-up activity on their children's gifts.
Removing a child also permanently removes their lists and associated gifts,
claims, and team-ups from that family.

## Development

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
npm run preview
```

The original photos, background, tree, and snow animation are served from `public/img`. Tailwind theme colors and intro animations are defined in `src/index.css`.
