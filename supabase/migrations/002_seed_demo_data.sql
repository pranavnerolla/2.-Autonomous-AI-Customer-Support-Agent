-- ResolveAI – Optional Sample Demo Data Seed Script
-- NOTE: All records created by this script are explicitly flagged with is_demo = true.
-- You can also load or clear demo data directly from the ResolveAI Settings page
-- once authenticated, which additionally embeds sample Knowledge Base documents
-- using your configured embedding provider.

-- Usage: Replace '00000000-0000-0000-0000-000000000001' with your Supabase Auth user UUID
-- if running manually in the Supabase SQL Editor.

do $$
declare
    v_user_id uuid := '00000000-0000-0000-0000-000000000001';
    v_workspace_id uuid;
    v_ticket_1 uuid;
    v_ticket_2 uuid;
    v_ticket_3 uuid;
begin
    -- Create demo workspace if none exists for that user
    insert into public.workspaces (owner_user_id, name, slug, support_email, company_description)
    values (
        v_user_id,
        'Acme Cloud Demo Workspace',
        'acme-cloud-demo',
        'support@acmecloud.example',
        'Demo B2B SaaS workspace for evaluating ResolveAI.'
    )
    on conflict (slug) do update set name = excluded.name
    returning id into v_workspace_id;

    insert into public.workspace_settings (workspace_id)
    values (v_workspace_id)
    on conflict (workspace_id) do nothing;

    insert into public.support_categories (workspace_id, name, description, default_priority)
    values
        (v_workspace_id, 'Billing & Invoices', 'Subscriptions, invoices, and payment updates', 'high'),
        (v_workspace_id, 'Account & SSO', 'Login, MFA, SAML SSO, and team permissions', 'medium'),
        (v_workspace_id, 'API & Integrations', 'REST API keys, webhooks, and SDK errors', 'medium'),
        (v_workspace_id, 'Refunds & Cancellations', 'Plan downgrades, cancellations, and refund requests', 'high')
    on conflict (workspace_id, name) do nothing;

    -- Sample demo tickets (clearly marked is_demo = true)
    insert into public.tickets (
        workspace_id, customer_name, customer_email, subject, status, priority, category,
        handled_by, requires_human, ai_confidence, first_response_at, resolved_at, is_demo, created_at
    ) values (
        v_workspace_id, '[DEMO] Elena Rostova', 'elena.rostova@example.com',
        'How do I rotate our production API key without downtime?',
        'resolved', 'medium', 'API & Integrations',
        'ai', false, 0.91, now() - interval '2 days' + interval '4 seconds', now() - interval '2 days' + interval '1 minute',
        true, now() - interval '2 days'
    ) returning id into v_ticket_1;

    insert into public.messages (ticket_id, workspace_id, sender_type, sender_name, content, confidence, is_grounded, created_at)
    values
        (v_ticket_1, v_workspace_id, 'customer', '[DEMO] Elena Rostova', 'How do I rotate our production API key without downtime?', null, null, now() - interval '2 days'),
        (v_ticket_1, v_workspace_id, 'ai', 'ResolveAI Agent', 'Sample demo record: You can generate a secondary API key in Settings > API Keys while keeping the primary key active for a 24-hour grace window before revoking it.', 0.91, true, now() - interval '2 days' + interval '4 seconds');

    insert into public.tickets (
        workspace_id, customer_name, customer_email, subject, status, priority, category,
        handled_by, requires_human, escalation_reason, escalated_at, ai_confidence, first_response_at, is_demo, created_at
    ) values (
        v_workspace_id, '[DEMO] Marcus Chen', 'marcus.chen@example.com',
        'Custom enterprise SLA addendum and annual invoice wire transfer',
        'escalated', 'urgent', 'Billing & Invoices',
        'human', true, 'Query asks for custom legal/SLA contract terms not covered in Knowledge Base (confidence 0.34 < 0.65).', now() - interval '6 hours',
        0.34, now() - interval '6 hours' + interval '3 seconds',
        true, now() - interval '6 hours'
    ) returning id into v_ticket_2;

    insert into public.messages (ticket_id, workspace_id, sender_type, sender_name, content, confidence, is_grounded, created_at)
    values
        (v_ticket_2, v_workspace_id, 'customer', '[DEMO] Marcus Chen', 'Can we get a custom 99.99% SLA addendum and pay our annual enterprise invoice via ACH wire?', null, null, now() - interval '6 hours'),
        (v_ticket_2, v_workspace_id, 'ai', 'ResolveAI Agent', 'I cannot verify custom SLA addendum terms from our documented policies. I have escalated your request to a human specialist who can assist with custom enterprise contracts and wire billing.', 0.34, false, now() - interval '6 hours' + interval '3 seconds');

    insert into public.tickets (
        workspace_id, customer_name, customer_email, subject, status, priority, category,
        handled_by, requires_human, assigned_to, ai_confidence, first_response_at, is_demo, created_at
    ) values (
        v_workspace_id, '[DEMO] Priya Nair', 'priya.nair@example.com',
        'SAML SSO metadata XML upload error on Okta',
        'in_progress', 'high', 'Account & SSO',
        'human', true, 'support@acmecloud.example', 0.48, now() - interval '3 hours',
        true, now() - interval '4 hours'
    ) returning id into v_ticket_3;

    insert into public.messages (ticket_id, workspace_id, sender_type, sender_name, content, confidence, is_grounded, created_at)
    values
        (v_ticket_3, v_workspace_id, 'customer', '[DEMO] Priya Nair', 'Uploading our Okta IdP metadata XML throws an invalid ACS URL error.', null, null, now() - interval '4 hours'),
        (v_ticket_3, v_workspace_id, 'agent', 'Alex (Support Lead)', 'Hi Priya, I am reviewing your SAML ACS configuration now and will share the exact entity ID format shortly.', null, null, now() - interval '3 hours');
end $$;
