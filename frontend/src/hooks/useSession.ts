import { useEffect, useRef, useState } from 'react';

export const useSession = () => {

    type AuthStatus = "loading" | "authenticated" | "anonymous" | "error";

    const [authStatus, setAuthStatus] = useState<AuthStatus>("loading");
    const sessionCheck = useRef<Promise<Response> | null>(null);

    useEffect(() => {
        let active = true;
        sessionCheck.current ??= fetch("/auth/session", {
            credentials: "same-origin",
        })
        const request = sessionCheck.current;

        request
            .then((response) => {
                if (!active) return;

                if (response.ok) {
                    setAuthStatus("authenticated");
                } else if (response.status === 401) {
                    setAuthStatus("anonymous");
                } else {
                    setAuthStatus("error");
                }
                return response.json();
            }).then((data) => {
                console.log('session data = ', data)
            }).catch(() => {
                if (active) setAuthStatus("error");
            }).finally(() => {
                sessionCheck.current = null;
            })

        return () => {
            active = false;
        };
    }, []);

    return {
        authStatus
    }
}