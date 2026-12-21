import {useMemo, useState, type FormEvent} from "react";
import {useNavigate} from "react-router-dom";
import {Button} from "@spica/ui-kit";
import styles from "./Profile.module.scss";
import {useAuth} from "../../contexts/AuthContext";
import {useUpdateIdentityMutation} from "../../store/api/identityApi";
import {useGetPoliciesQuery} from "../../store/api/policyApi";
import {extractErrorMessage, silentErrors} from "../../store/errorToast";
import {idOf} from "../../utils/recordKey";
import {LOGIN_PATH} from "../../utils/returnTo";
import {validatePassword} from "../../utils/credentialRules";

const Profile = () => {
  const navigate = useNavigate();
  const {user, logout} = useAuth();
  const identityId = idOf(user);
  const [updateIdentity, {isLoading}] = useUpdateIdentityMutation(silentErrors("profile"));
  const {data: policies} = useGetPoliciesQuery();

  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState<string | null>(null);

  const policyNames = useMemo(() => {
    const names = new Map<string, string>();
    (policies ?? []).forEach(policy => names.set(idOf(policy)!, policy.name));
    return (user?.policies ?? []).map(id => names.get(id) ?? id);
  }, [policies, user?.policies]);

  const handleLogout = () => {
    navigate(LOGIN_PATH);
    logout();
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!identityId || !user) return;
    const passwordError = validatePassword(password, true);
    if (passwordError) {
      setError(passwordError);
      return;
    }
    if (password !== confirmation) {
      setError("Passwords do not match.");
      return;
    }
    setError(null);
    try {
      await updateIdentity({
        id: identityId,
        body: {identifier: user.identifier, password}
      }).unwrap();
      handleLogout();
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  if (!user) return null;

  return (
    <div className={styles.page}>
      <div className={styles.title}>Profile</div>

      <section className={styles.card}>
        <div className={styles.row}>
          <span className={styles.label}>Identifier</span>
          <span className={styles.value}>{user.identifier}</span>
        </div>
        <div className={styles.row}>
          <span className={styles.label}>Policies</span>
          {policyNames.length ? (
            <div className={styles.policies}>
              {policyNames.map(name => (
                <span key={name} className={styles.policy}>
                  {name}
                </span>
              ))}
            </div>
          ) : (
            <span className={styles.value}>None</span>
          )}
        </div>
        <div className={styles.actions}>
          {identityId && (
            <Button
              variant="outlined"
              color="default"
              onClick={() =>
                navigate("/passport/identity", {state: {openIdentityId: identityId}})
              }
            >
              Manage identity and 2FA
            </Button>
          )}
          <Button variant="outlined" color="danger" onClick={handleLogout}>
            Log out
          </Button>
        </div>
      </section>

      <form className={styles.card} onSubmit={handleSubmit}>
        <div className={styles.cardTitle}>Change password</div>
        <label className={styles.row}>
          <span className={styles.label}>New password</span>
          <input
            className={styles.input}
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={event => setPassword(event.target.value)}
          />
        </label>
        <label className={styles.row}>
          <span className={styles.label}>Confirm new password</span>
          <input
            className={styles.input}
            type="password"
            autoComplete="new-password"
            value={confirmation}
            onChange={event => setConfirmation(event.target.value)}
          />
        </label>
        {error && (
          <div className={styles.error} role="alert">
            {error}
          </div>
        )}
        <div className={styles.hint}>You will be signed out and asked to log in again.</div>
        <div className={styles.actions}>
          <Button type="submit" loading={isLoading} disabled={isLoading || !password}>
            Change password
          </Button>
        </div>
      </form>
    </div>
  );
};

export default Profile;
