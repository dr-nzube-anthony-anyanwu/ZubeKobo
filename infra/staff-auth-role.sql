-- Privileged prerequisite for staff V3. The staff sign-in capability, used only by the Command
-- login pool. It holds no table privileges: only the staff sign-in and session functions.
CREATE ROLE zk_staff_auth NOLOGIN;
