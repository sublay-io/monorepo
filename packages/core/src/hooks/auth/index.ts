export { default as useAuth, type UseAuthValues, type SignUpWithEmailAndPasswordProps, type SignInWithEmailAndPasswordProps, type ChangePasswordProps, type SetPasswordProps } from './useAuth';
export { default as useAccountSync } from './useAccountSync';
export { default as useAccounts, type UseAccountsValues, type StoredAccount } from './useAccounts';
export { default as useSwitchAccount, type UseSwitchAccountValues } from './useSwitchAccount';
export { default as useAddAccount, type UseAddAccountValues } from './useAddAccount';
export { default as useRemoveAccount, type UseRemoveAccountValues } from './useRemoveAccount';
export { default as useSignOutAll, type UseSignOutAllValues } from './useSignOutAll';
export { default as useRequestPasswordReset, type RequestPasswordResetProps } from './useRequestPasswordReset';
export { default as useSendVerificationEmail, type SendVerificationEmailProps } from './useSendVerificationEmail';
export { default as useVerifyEmail, type VerifyEmailProps } from './useVerifyEmail';
export { default as useRequestAccountDeletion } from './useRequestAccountDeletion';
export { default as useConfirmAccountDeletion, type ConfirmAccountDeletionProps } from './useConfirmAccountDeletion';
export { default as useOAuthIdentities, type OAuthIdentity, type UseOAuthIdentitiesValues } from './useOAuthIdentities';
export {
  activateStoredAccount,
  AccountTransitionError,
  ACCOUNT_TRANSITION_FAILED_MESSAGE,
  type ActivateStoredAccountArgs,
} from './accountTransition';
