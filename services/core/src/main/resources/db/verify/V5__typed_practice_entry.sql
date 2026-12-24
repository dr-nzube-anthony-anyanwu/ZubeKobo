-- Story v2. Typed fictional entry at every tier, beside the existing samples. V1–V4 stay as applied.
-- Java checks the typed practice formats, keeps no raw text and maps each entry to one of these codes.
-- The codes fit the original rule (DEMO-<WORD>-<NN>), so submit2, history, review and Command are unchanged.
-- A customer request can never name a TYPED code directly: only Java's format check produces one.
INSERT INTO verify.fixture(code, tier, label, kind) VALUES
    ('DEMO-TYPEDID-01', 'TIER_1', 'Typed practice identity · format accepted', 'IDENTITY'),
    ('DEMO-TYPEDID-02', 'TIER_1', 'Typed practice identity · practice code 0000 marks it expired', 'IDENTITY'),
    ('DEMO-TYPEDSELFIE-01', 'TIER_2', 'Typed practice ID · on-device camera step', 'SELFIE'),
    ('DEMO-TYPEDSELFIE-02', 'TIER_2', 'Typed practice ID · sample portrait A', 'SELFIE'),
    ('DEMO-TYPEDSELFIE-03', 'TIER_2', 'Typed practice ID · sample portrait B (retake case)', 'SELFIE'),
    ('DEMO-TYPEDSELFIE-04', 'TIER_2', 'Typed practice ID · practice code 0000 marks it expired', 'SELFIE'),
    ('DEMO-TYPEDADDR-01', 'TIER_3', 'Typed fictional address on a Demo street', 'ADDRESS'),
    ('DEMO-TYPEDBILL-01', 'TIER_3', 'Typed practice electricity bill · watermarked preview', 'BILL'),
    ('DEMO-TYPEDBILL-02', 'TIER_3', 'Typed practice water bill · watermarked preview', 'BILL'),
    ('DEMO-TYPEDBILL-03', 'TIER_3', 'Typed practice bill · practice code 0000 marks it out of date', 'BILL');
