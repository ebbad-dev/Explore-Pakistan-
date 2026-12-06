import { createContext, useContext } from 'react';

// Deliberately separate from the public site's AppContext (src/main.jsx) —
// the admin area only needs the signed-in profile (for the RequireAdmin
// guard and displaying who's signed in) plus its own toast notifications;
// it does not need to touch any of the public site's guest/local state.
export const AdminContext = createContext(null);
export const useAdmin = () => useContext(AdminContext);
