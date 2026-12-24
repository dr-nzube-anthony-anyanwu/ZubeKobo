import { useEffect, useState } from "react";
import { currentCustomer } from "./auth";

/**
 * Public pages only: whether a customer is signed in, so account actions can read "Go to dashboard".
 * A plain read of /me: it never renews or changes the session, and nothing from the reply is kept or shown.
 * Until the answer arrives (and without scripts) the public actions are shown.
 */
export function useSignedIn(): boolean {
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    let live = true;
    currentCustomer()
      .then(({ me }) => { if (live) setSignedIn(me !== null); })
      .catch(() => {});
    return () => { live = false; };
  }, []);
  return signedIn;
}
