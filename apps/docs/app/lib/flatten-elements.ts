import {Children, Fragment, isValidElement, type ReactElement, type ReactNode} from "react";

export function flattenElements<P>(children: ReactNode): ReactElement<P>[] {
  return Children.toArray(children).flatMap(child => {
    if (!isValidElement<{children?: ReactNode}>(child)) {
      return [];
    }
    if (child.type == Fragment) {
      return flattenElements<P>(child.props.children);
    }
    return [child as ReactElement<P>];
  });
}
