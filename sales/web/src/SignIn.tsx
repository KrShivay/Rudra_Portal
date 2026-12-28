import { useEffect, useRef, useState } from "react";
import { Alert, Card, Stack, TextField, Typography } from "@mui/material";
import { Button } from "@rd/ui";
import type { Client, SalesError } from "./api";
import type {
  SalesAuthCaptchaApiResponse as ImageData,
  SalesAuthOtpResendApiResponse as Issue,
} from "./api/generated-api";
import type { Messages } from "./messages";

type Challenge = Issue & { challengeId: string; started: number };
export function SignIn({
  client,
  m,
  notice,
  onVerified,
}: {
  client: Client;
  m: Messages;
  notice?: "expired" | "replaced";
  onVerified: () => void;
}) {
  const [mobile, setMobile] = useState("");
  const [answer, setAnswer] = useState("");
  const [otp, setOtp] = useState("");
  const [image, setImage] = useState<ImageData & { until: number }>();
  const [challenge, setChallenge] = useState<Challenge>();
  const [now, setNow] = useState(Date.now);
  const [busy, setBusy] = useState<"refresh" | "login" | "verify" | "resend">();
  const [failure, setFailure] = useState<SalesError>();
  const [invalid, setInvalid] = useState({ mobile: false, answer: false, otp: false });
  const mobileRef = useRef<HTMLInputElement>(null),
    answerRef = useRef<HTMLInputElement>(null),
    otpRef = useRef<HTMLInputElement>(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const dirty = Boolean(challenge || mobile || answer);
  useEffect(() => {
    if (!dirty) return;
    const guard = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [dirty]);
  useEffect(() => {
    let active = true;
    setBusy("refresh");
    setImage(undefined);
    setAnswer("");
    void client
      .captcha()
      .then(
        (data) => {
          if (active) setImage({ ...data, until: Date.now() + 1000 * data.expiresIn });
        },
        (error) => {
          if (active) setFailure(error);
        },
      )
      .finally(() => {
        if (active) setBusy(undefined);
      });
    return () => {
      active = false;
    };
  }, [client, revision]);
  const refresh = () => {
    setFailure(undefined);
    setInvalid({ mobile: false, answer: false, otp: false });
    setRevision((n) => n + 1);
  };
  const imageExpired = image && now >= image.until;
  const elapsed = challenge ? Math.max(0, Math.floor((now - challenge.started) / 1000)) : 0;
  const wait = Math.max(0, (challenge?.resendIn ?? 0) - elapsed);
  const expired = challenge && elapsed >= challenge.expiresIn;
  const terminal =
    challenge &&
    (failure?.code === "SALES_CHALLENGE_INVALID" || failure?.code === "OTP_LIMIT_REACHED");
  const wrong = failure?.code === "OTP_INVALID";
  const badImage = failure?.code === "CAPTCHA_INVALID";
  const problem = failure && !wrong && !badImage && failure.code !== "OTP_EXPIRED" && !terminal;
  async function submit(resend = false) {
    if (
      busy ||
      (!challenge && (!image || Date.now() >= image.until)) ||
      (!resend && (expired || terminal))
    )
      return;
    const errors = {
      mobile: !challenge && !/^[6-9]\d{9}$/.test(mobile),
      answer: !challenge && (!image || answer.trim().length !== image.length),
      otp: !!challenge && !resend && !/^\d{6}$/.test(otp),
    };
    setInvalid(errors);
    const field = errors.mobile
      ? mobileRef
      : errors.answer
        ? answerRef
        : errors.otp
          ? otpRef
          : null;
    if (field) {
      field.current?.focus();
      field.current?.scrollIntoView?.({ block: "nearest" });
      return;
    }
    setFailure(undefined);
    setBusy(!challenge ? "login" : resend ? "resend" : "verify");
    try {
      if (!challenge && image) {
        const { challengeId, expiresIn, resendIn, sendsLeft } = await client.login({
          mobile,
          captcha: { id: image.id, answer: answer.trim() },
        });
        setChallenge({ challengeId, expiresIn, resendIn, sendsLeft, started: Date.now() });
        setMobile("");
        setAnswer("");
        setImage(undefined);
      } else if (challenge && resend) {
        const result = await client.resend(challenge.challengeId);
        setChallenge({ ...result, challengeId: challenge.challengeId, started: Date.now() });
        setOtp("");
      } else if (challenge) {
        await client.verify(challenge.challengeId, otp);
        onVerified();
      }
    } catch (error) {
      const err = error as SalesError;
      setFailure(err);
      if (challenge && err.code === "OTP_EXPIRED") {
        setChallenge({ ...challenge, expiresIn: 0 });
        setOtp("");
      } else if (err.status === 401) {
        setMobile("");
        setChallenge(undefined);
        setOtp("");
        refresh();
      } else if (!challenge) setRevision((n) => n + 1);
      else if (!resend) setOtp("");
    } finally {
      setBusy(undefined);
    }
  }
  useEffect(() => {
    if (!busy && challenge) otpRef.current?.focus();
    else if (!busy && badImage) answerRef.current?.focus();
  }, [challenge, busy, badImage]);
  return (
    <Stack
      component="main"
      data-testid="sales-signin"
      sx={{ maxWidth: 460, mx: "auto", p: 2, mt: { xs: 1, md: 6 } }}
    >
      <Card sx={{ p: { xs: 2, sm: 3 } }}>
        <Stack
          component="form"
          autoComplete="off"
          noValidate
          data-testid="sales-form"
          spacing={2}
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <Typography variant="h1" component="h1">
            {m.signIn}
          </Typography>
          {notice && !challenge && (
            <Alert severity="info" data-testid="sales-session">
              {m[notice]}
            </Alert>
          )}
          {problem && (
            <Alert severity="error" data-testid="sales-error">
              {failure.status === 429 ? m.limit : m.unavailable}{" "}
              {failure.requestId && m.reference + " " + failure.requestId}
            </Alert>
          )}
          {!challenge ? (
            <>
              <TextField
                data-testid="sales-mobile-field"
                label={m.mobile}
                type="tel"
                autoComplete="off"
                inputRef={mobileRef}
                inputProps={{ "data-testid": "sales-mobile", inputMode: "numeric", maxLength: 10 }}
                value={mobile}
                disabled={busy === "login"}
                onChange={(e) => {
                  setMobile(e.target.value);
                  setInvalid({ ...invalid, mobile: false });
                }}
                error={invalid.mobile}
                FormHelperTextProps={{ role: "alert" }}
                helperText={invalid.mobile && m.mobileError}
              />
              <Stack
                direction="row"
                alignItems="center"
                justifyContent="space-between"
                flexWrap="wrap"
              >
                {image && !imageExpired && (
                  <img
                    data-testid="sales-image"
                    src={image.image}
                    alt={m.image}
                    style={{ maxWidth: "100%" }}
                  />
                )}
                {imageExpired && (
                  <Typography data-testid="sales-image-expired" role="alert">
                    {m.captchaExpired}
                  </Typography>
                )}
                <Button testId="sales-refresh" type="button" disabled={!!busy} onClick={refresh}>
                  {busy === "refresh" ? m.checking : !image ? m.retry : m.refresh}
                </Button>
              </Stack>
              <TextField
                data-testid="sales-captcha-field"
                label={m.captcha}
                inputRef={answerRef}
                autoComplete="off"
                inputProps={{ "data-testid": "sales-captcha", maxLength: image?.length }}
                value={answer}
                disabled={!!busy || !image || imageExpired}
                onChange={(e) => {
                  setAnswer(e.target.value);
                  setInvalid({ ...invalid, answer: false });
                  if (badImage) setFailure(undefined);
                }}
                error={invalid.answer || badImage}
                FormHelperTextProps={{ role: "alert" }}
                helperText={(invalid.answer || badImage) && m.invalid}
              />
              <Button
                type="submit"
                testId="sales-send"
                variant="contained"
                disabled={!!busy || !image || imageExpired}
              >
                {busy === "login" ? m.sending : problem && image ? m.retry : m.send}
              </Button>
            </>
          ) : (
            <>
              <Typography role="status" data-testid="sales-sent">
                {m.sent}
              </Typography>
              {(expired || terminal) && (
                <Alert severity="warning" data-testid="sales-expired">
                  {failure?.code === "OTP_LIMIT_REACHED" ? m.limit : m.timeout}
                </Alert>
              )}
              {!expired && !terminal && (
                <>
                  <TextField
                    data-testid="sales-otp-field"
                    label={m.code}
                    inputRef={otpRef}
                    autoComplete="off"
                    inputProps={{ "data-testid": "sales-otp", inputMode: "numeric", maxLength: 6 }}
                    value={otp}
                    disabled={!!busy}
                    onChange={(e) => {
                      setOtp(e.target.value);
                      setInvalid({ ...invalid, otp: false });
                      if (wrong) setFailure(undefined);
                    }}
                    error={invalid.otp || wrong}
                    FormHelperTextProps={{ role: "alert" }}
                    helperText={wrong ? m.wrong : invalid.otp && m.format}
                  />
                  <Button type="submit" testId="sales-verify" variant="contained" disabled={!!busy}>
                    {busy === "verify" ? m.checking : problem ? m.retry : m.verify}
                  </Button>
                </>
              )}
              <Typography role="status" data-testid="sales-left">
                {m.left} {challenge.sendsLeft}
              </Typography>
              {!terminal && challenge.sendsLeft > 0 && challenge.resendIn !== null && (
                <Button
                  type="button"
                  testId="sales-resend"
                  onClick={() => void submit(true)}
                  disabled={!!busy || wait > 0}
                >
                  {busy === "resend"
                    ? m.sending
                    : wait
                      ? m.wait + " " + wait + m.seconds
                      : m.resend}
                </Button>
              )}
              <Button
                type="button"
                testId="sales-back"
                disabled={!!busy}
                onClick={() => {
                  setChallenge(undefined);
                  setOtp("");
                  refresh();
                }}
              >
                {terminal || expired ? m.restart : m.change}
              </Button>
            </>
          )}
        </Stack>
      </Card>
    </Stack>
  );
}
