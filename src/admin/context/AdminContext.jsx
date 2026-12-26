import { createContext, useContext } from 'react';

// Deliberately separate from the public site's AppContext
export const AdminContext = createContext(null);
export const useAdmin = () => useContext(AdminContext);
