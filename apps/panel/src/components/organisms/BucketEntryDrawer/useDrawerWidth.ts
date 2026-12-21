import {useEffect, useState} from "react";

const DRAWER_WIDTH_PX = 475;
const FULL_WIDTH_BREAKPOINT_PX = 600;

const widthFor = (viewport: number, desktopWidth: number) =>
  viewport < FULL_WIDTH_BREAKPOINT_PX ? viewport : desktopWidth;

export function useDrawerWidth(desktopWidth: number = DRAWER_WIDTH_PX): number {
  const [width, setWidth] = useState(() =>
    typeof window === "undefined" ? desktopWidth : widthFor(window.innerWidth, desktopWidth)
  );

  useEffect(() => {
    const onResize = () => setWidth(widthFor(window.innerWidth, desktopWidth));
    onResize();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [desktopWidth]);

  return width;
}
