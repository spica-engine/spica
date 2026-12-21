import {createContext, useContext} from "react";
import type {ConfigFieldErrors} from "../../../pages/config/configValidation";

const EMPTY_ERRORS: ConfigFieldErrors = {};

export const ConfigFieldErrorsContext = createContext<ConfigFieldErrors>(EMPTY_ERRORS);

export function useConfigFieldError(path: string): string | undefined {
  return useContext(ConfigFieldErrorsContext)[path];
}
