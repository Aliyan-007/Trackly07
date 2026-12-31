import googleG from '../../assets/google-g.svg';

/** Official Google mark; authentication remains owned by useGoogleAuth/AuthContext. */
export function GoogleButton({
  busy,
  disabled,
  onClick,
}: {
  busy: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      className="btn btn-google google-sign-in-button"
      type="button"
      disabled={disabled || busy}
      aria-busy={busy}
      onClick={onClick}
    >
      <img src={googleG} className="google-g-icon" alt="" aria-hidden="true" />
      {busy ? 'Opening Google…' : 'Continue with Google'}
    </button>
  );
}
