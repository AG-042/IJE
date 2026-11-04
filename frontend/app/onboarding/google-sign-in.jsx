"use client";

import Script from "next/script";
import { useCallback, useEffect, useRef, useState } from "react";

const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;

export default function GoogleSignIn({ disabled, onCredential, onError, clientId = GOOGLE_CLIENT_ID }) {
  const containerRef = useRef(null);
  const renderedClientIdRef = useRef(null);
  const credentialHandlerRef = useRef(onCredential);
  const errorHandlerRef = useRef(onError);
  const [scriptReady, setScriptReady] = useState(false);

  useEffect(() => {
    credentialHandlerRef.current = onCredential;
    errorHandlerRef.current = onError;
  }, [onCredential, onError]);

  const renderButton = useCallback(() => {
    if (!clientId || !scriptReady || !window.google || !containerRef.current) return;
    if (renderedClientIdRef.current === clientId) return;
    containerRef.current.replaceChildren();
    window.google.accounts.id.initialize({
      client_id: clientId,
      callback: (response) => {
        if (response?.credential) credentialHandlerRef.current(response.credential);
        else errorHandlerRef.current("Google didn’t return a sign-in credential.");
      },
      use_fedcm_for_prompt: true,
    });
    window.google.accounts.id.renderButton(containerRef.current, {
      type: "standard",
      theme: "outline",
      size: "large",
      shape: "pill",
      text: "continue_with",
      width: 320,
    });
    renderedClientIdRef.current = clientId;
  }, [clientId, scriptReady]);

  useEffect(() => {
    renderButton();
  }, [renderButton]);

  if (!clientId) {
    return <p className="google-unavailable">Google sign-in needs a client ID in local configuration.</p>;
  }

  return (
    <div className={disabled ? "google-sign-in google-sign-in-disabled" : "google-sign-in"} aria-disabled={disabled}>
      <Script src="https://accounts.google.com/gsi/client" strategy="afterInteractive" onReady={() => setScriptReady(true)} />
      <div ref={containerRef} />
    </div>
  );
}
