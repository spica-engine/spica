import React from "react";
import {Navigate, useLocation} from "react-router-dom";
import {useSelector} from "react-redux";
import {selectIsAuthenticated} from "../../store/slices/authSlice";
import {LOGIN_PATH, toReturnTo} from "../../utils/returnTo";

interface ProtectedRouteProps {
  children: React.ReactNode;
}

const ProtectedRoute: React.FC<ProtectedRouteProps> = ({children}) => {
  const isAuthenticated = useSelector(selectIsAuthenticated);
  const location = useLocation();

  if (!isAuthenticated) {
    return <Navigate to={LOGIN_PATH} replace state={{from: toReturnTo(location)}} />;
  }

  return <>{children}</>;
};

export default ProtectedRoute;
