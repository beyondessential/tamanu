import type { PureAbility } from '@casl/ability';
import NetInfo from '@react-native-community/netinfo';
import type { NavigationContainerRef } from '@react-navigation/native';
import React, {
  createContext,
  type PropsWithChildren,
  type RefObject,
  useContext,
  useEffect,
  useState,
} from 'react';
import { compose } from 'redux';
import type { User } from '~/models/User';
import { readConfig } from '~/services/config';
import { OutdatedVersionError } from '~/services/error';
import { recordPendingUpdate } from '~/services/update/pendingUpdate';
import type { IUser, ReconnectWithPasswordParameters, SyncConnectionParameters } from '~/types';
import { withAuth } from '~/ui/containers/Auth';
import { BackendContext } from '~/ui/contexts/BackendContext';
import { buildAbility } from '~/ui/helpers/ability';
import { resolveAuthErrorAction } from '~/ui/helpers/auth';
import { Routes } from '~/ui/helpers/routes';
import type { RootStackParamList } from '~/ui/navigation/stacks/Core';
import type { WithAuthStoreProps } from '~/ui/store/ducks/auth';
import type { ChangePasswordFormModel } from '/interfaces/forms/ChangePasswordFormProps';
import type { ResetPasswordFormModel } from '/interfaces/forms/ResetPasswordFormProps';

interface AuthProviderProps extends WithAuthStoreProps {
  navRef: RefObject<NavigationContainerRef<RootStackParamList>>;
}

interface AuthContextData {
  user: IUser;
  ability: PureAbility;
  signedIn: boolean;
  signIn: (params: SyncConnectionParameters) => Promise<void>;
  signOut: () => void;
  reconnectWithPassword: (params: ReconnectWithPasswordParameters) => Promise<void>;
  signOutClient: (signedOutFromInactivity: boolean) => void;
  isUserAuthenticated: () => boolean;
  setUserFirstSignIn: () => void;
  checkFirstSession: () => boolean;
  requestResetPassword: (params: ResetPasswordFormModel) => void;
  resetPasswordLastEmailUsed: string;
  changePassword: (params: ChangePasswordFormModel) => void;
  settings: object;
}

const AuthContext = createContext<AuthContextData>({} as AuthContextData);

const signUpRoutes = new Set([Routes.SignUpStack.Index, Routes.SignUpStack.SignIn]);

const Provider = ({
  setToken,
  setRefreshToken,
  setUser,
  setSignedInStatus,
  signedIn,
  children,
  signOutUser,
  navRef,
  ...props
}: PropsWithChildren<AuthProviderProps>) => {
  const backend = useContext(BackendContext);
  const checkFirstSession = (): boolean => props.isFirstTime;
  const [user, setUserData] = useState<User>();
  const [settings, setSettings] = useState({});
  const [ability, setAbility] = useState(null);
  const [resetPasswordLastEmailUsed, setResetPasswordLastEmailUsed] = useState('');
  const [preventSignOutOnFailure, setPreventSignOutOnFailure] = useState(false);

  const setUserFirstSignIn = (): void => {
    props.setFirstSignIn(false);
  };

  const isUserAuthenticated = (): boolean => props.token !== null && props.user !== null;

  /** Null when the user has no permissions cached on this device */
  const generateAbilityForUser = (user: IUser): PureAbility | null => {
    const permissions = backend.permissions.getForUser(user.id);
    return permissions ? buildAbility(user, permissions) : null;
  };

  const setContextUserAndAbility = (userData, abilityObject: PureAbility): void => {
    setUserData(userData);
    setAbility(abilityObject);
  };

  const signInAs = (authenticatedUser): void => {
    // Destructure the local password out of the user object - it only needs to be in
    // the database, we don't need or want to store it in app state as well.
    const userData = { ...authenticatedUser };
    delete userData.password;
    const abilityObject = generateAbilityForUser(userData);
    if (!abilityObject) {
      throw new Error('No permissions are stored on this device for the signing-in user');
    }
    setUser(userData);
    setContextUserAndAbility(userData, abilityObject);
    setSignedInStatus(true);
  };

  const localSignIn = async (params: SyncConnectionParameters): Promise<void> => {
    const usr = await backend.auth.localSignIn(params, generateAbilityForUser);
    signInAs(usr);
  };

  const reconnectWithPassword = async (params: ReconnectWithPasswordParameters): Promise<void> => {
    const serverLocation = await readConfig('syncServerLocation');
    const payload = {
      email: user?.email,
      server: serverLocation,
      password: params.password,
    };
    setPreventSignOutOnFailure(true);
    await remoteSignIn(payload);
    backend.syncManager.triggerSync();
  };

  const remoteSignIn = async (params: SyncConnectionParameters): Promise<void> => {
    const { user: usr, settings, token, refreshToken } = await backend.auth.remoteSignIn(params);
    // first, so a sign-in it refuses leaves no session behind
    signInAs(usr);
    setToken(token);
    setSettings(settings);
    setRefreshToken(refreshToken);
  };

  const signIn = async (params: SyncConnectionParameters): Promise<void> => {
    const network = await NetInfo.fetch();
    if (network.isConnected) {
      await remoteSignIn(params);
    } else {
      await localSignIn(params);
    }

    // When user first sign in and has not chosen a facility, don't start the sync service yet
    const facilityId = await readConfig('facilityId', '');
    if (facilityId) {
      backend.syncManager.triggerSync(); // we deliberately don't await this
    }
  };

  const signOut = (): void => {
    backend.stopSyncService(); // we deliberately don't await this
    signOutUser();
    signOutClient(false);
  };

  // Sign out UI while preserving sync service
  const signOutClient = (signedOutFromInactivity: boolean): void => {
    setSignedInStatus(false);
    const currentRoute = navRef.current?.getCurrentRoute()?.name;
    if (currentRoute && !signUpRoutes.has(currentRoute)) {
      navRef.current?.reset({
        index: 0,
        routes: [
          {
            name: Routes.SignUpStack.Index,
            params: { signedOutFromInactivity },
          },
        ],
      });
    }
  };

  const requestResetPassword = async (params: ResetPasswordFormModel): Promise<void> => {
    await backend.auth.requestResetPassword(params);
    setResetPasswordLastEmailUsed(params.email);
  };

  const changePassword = async (params: ChangePasswordFormModel): Promise<void> => {
    await backend.auth.changePassword(params);
  };

  // start a session if there's a stored token
  useEffect(() => {
    if (props.token && props.user) {
      backend.auth.startSession(props.token, props.refreshToken);
    } else {
      backend.auth.endSession();
    }
  }, [backend, props.token, props.user]);

  // sets state again after launching the app
  useEffect(() => {
    if (!props.token || !props.user) return;
    const abilityObject = generateAbilityForUser(props.user);
    if (abilityObject) {
      setContextUserAndAbility(props.user, abilityObject);
    } else {
      signOut();
    }
  }, []);

  // Sign user out if an auth error was thrown
  // except if user is trying to reconnect with password from modal interface
  useEffect(() => {
    const errHandler = (error: Error): void => {
      // An out-of-date app keeps working offline while its update downloads, so the rejection is
      // remembered — which pauses sync and raises the banner — and the session is left alone.
      if (error instanceof OutdatedVersionError) {
        // No address means nothing to update to: the app is too new for its server, or the server
        // has no update address set. Sync then reports the rejection as an ordinary sync error.
        if (error.updateUrl) {
          recordPendingUpdate(error.updateUrl);
        }
        return;
      }

      const { shouldSignOut, nextPreventSignOutOnFailure } =
        resolveAuthErrorAction(preventSignOutOnFailure);
      // reset the flag so a subsequent auth error is no longer skipped
      setPreventSignOutOnFailure(nextPreventSignOutOnFailure);
      if (shouldSignOut) {
        signOut();
      }
    };
    backend.auth.emitter.on('authError', errHandler);
    return () => {
      backend.auth.emitter.off('authError', errHandler);
    };
  }, [backend, props.token, preventSignOutOnFailure]);

  return (
    <AuthContext.Provider
      value={{
        setUserFirstSignIn,
        signIn,
        signOut,
        reconnectWithPassword,
        signOutClient,
        isUserAuthenticated,
        checkFirstSession,
        user,
        signedIn,
        ability,
        settings,
        requestResetPassword,
        resetPasswordLastEmailUsed,
        changePassword,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const AuthProvider = compose(withAuth)(Provider);
export const useAuth = (): AuthContextData => useContext(AuthContext);
export default AuthContext;
