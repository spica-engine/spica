import {index, route, type RouteConfig} from "@react-router/dev/routes";

export default [index("routes/home.tsx"), route("*", "routes/doc.tsx")] satisfies RouteConfig;
