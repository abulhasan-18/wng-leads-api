-- Optional realistic seed data for local development / live demo
-- Uses fictional 555-01XX NANP phone numbers and example.com emails.
-- Safe to run multiple times (skips existing phone numbers).

INSERT INTO public.leads (name, phone, email, source, budget, looking_for, status, created_at, updated_at)
VALUES
  (
    'Priya Patel',
    '+19055550111',
    'priya.patel@example.com',
    'website',
    925000,
    '3-bed detached in Brampton (Mount Pleasant)',
    'new',
    now() - interval '2 hours',
    now() - interval '2 hours'
  ),
  (
    'Marcus Thompson',
    '+16475550122',
    'marcus.t@example.com',
    'instagram',
    740000,
    '2-bed condo near Square One, Mississauga',
    'contacted',
    now() - interval '1 day',
    now() - interval '6 hours'
  ),
  (
    'Elena Rostova',
    '+14165550133',
    'elena.rostova@example.com',
    'referral',
    1350000,
    '4-bed semi-detached in Oakville or Burlington',
    'qualified',
    now() - interval '3 days',
    now() - interval '12 hours'
  ),
  (
    'David Kim',
    '+14375550144',
    'david.kim@example.com',
    'facebook',
    810000,
    'Townhouse in Vaughan near subway extension',
    'contacted',
    now() - interval '4 days',
    now() - interval '1 day'
  ),
  (
    'Sophia Nguyen',
    '+12895550155',
    'sophia.nguyen@example.com',
    'phone',
    1120000,
    'Detached home with finished basement in Markham',
    'closed_won',
    now() - interval '9 days',
    now() - interval '2 days'
  ),
  (
    'Liam O''Connor',
    '+14165550166',
    NULL,
    'website',
    650000,
    '1-bed + den condo in North York',
    'closed_lost',
    now() - interval '12 days',
    now() - interval '5 days'
  )
ON CONFLICT (phone) DO NOTHING;

-- Attach chronological agent notes for seeded leads that don't have notes yet
INSERT INTO public.lead_notes (lead_id, content, created_at)
SELECT l.id, n.content, n.created_at
FROM public.leads l
JOIN (
  VALUES
    ('+19055550111', 'Submitted Brampton home valuation & buyer form on website.', now() - interval '2 hours'),
    ('+16475550122', 'Replied to Instagram story ad about Mississauga condos.', now() - interval '1 day'),
    ('+16475550122', 'Spoke on phone; prefers south-facing unit with 1 parking spot.', now() - interval '6 hours'),
    ('+14165550133', 'Referred by past client. Pre-approved up to $1.4M.', now() - interval '3 days'),
    ('+14165550133', 'Booked 3 Oakville showings for Saturday afternoon.', now() - interval '12 hours'),
    ('+14375550144', 'Facebook Lead Ad capture; left voicemail and sent intro SMS.', now() - interval '4 days'),
    ('+12895550155', 'Called office line directly; looking for quick closing.', now() - interval '9 days'),
    ('+12895550155', 'Offer accepted in Markham — firm closing next month.', now() - interval '2 days'),
    ('+14165550166', 'Decided to pause search and renew current lease for 12 months.', now() - interval '5 days')
) AS n(phone, content, created_at)
  ON l.phone = n.phone
WHERE NOT EXISTS (
  SELECT 1 FROM public.lead_notes existing WHERE existing.lead_id = l.id
);
