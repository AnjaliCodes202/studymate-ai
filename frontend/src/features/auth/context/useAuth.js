import { createContext, useContext } from 'react';

// FE-9: the context and its hook live here, apart from the provider component.
//
// `react-refresh/only-export-components` refuses a file that exports both a
// component and something else, because React Fast Refresh cannot reload it
// reliably — an edit to the provider would not propagate to consumers of the
// hook. Splitting is the fix the rule asks for; the alternative was relaxing the
// rule, which would have left the reload hazard in place.
//
// This file exports no component, so the rule does not apply to it.

export const AuthContext = createContext(null);

export const useAuth = () => useContext(AuthContext);
