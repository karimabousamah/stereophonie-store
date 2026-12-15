import AdminAuthForm from "./admin-auth-form";
import AdminOtpForm from "./admin-otp-form";
import "./admin-auth-v2.css";

type LoginPageProps = {
  searchParams: Promise<{
    error?: string;
    step?: string;
  }>;
};

export default async function AdminLoginPage({
  searchParams,
}: LoginPageProps) {
  const { error, step } = await searchParams;
  const otpMode = step === "otp";

  return (
    <main id="st-admin-auth-v2" className="authv2">

      <div className="authv2-workspace">
        <section
          className="authv2-card"
          aria-labelledby="authv2-title"
        >
          <div className="authv2-heading">

            <p className="authv2-eyebrow">
              {otpMode
                ? "Identity verification"
                : "Administrator access"}
            </p>

            <h1 id="authv2-title">
              {otpMode
                ? "Verify your identity"
                : "Sign in to Admin"}
            </h1>

            {otpMode ? (
              <p className="authv2-description">
                Enter the six-digit security code sent to your
                administrator email. The code expires in 10 minutes.
              </p>
            ) : null}
          </div>

          {error ? (
            <div
              className="authv2-error"
              role="alert"
            >
              <span className="authv2-error-icon">!</span>
              <div>
                <strong>
                  {otpMode
                    ? "Verification unsuccessful"
                    : "Unable to sign in"}
                </strong>
                <p>{error}</p>
              </div>
            </div>
          ) : null}

          {otpMode ? (
            <AdminOtpForm key={`otp-${error ?? ""}`} />
          ) : (
            <AdminAuthForm key={`login-${error ?? ""}`} />
          )}

        </section>
      </div>

      <footer className="authv2-footer">
        <span>
          © {new Date().getFullYear()} Stereophonie Store
        </span>
        <span>Administration portal</span>
      </footer>
    </main>
  );
}
