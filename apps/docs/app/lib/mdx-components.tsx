import type {MDXComponents} from "mdx/types";
import type {HTMLAttributes, TableHTMLAttributes} from "react";
import {Badge, type BadgeVariant} from "~/components/atoms/badge/Badge";
import {Kbd} from "~/components/atoms/kbd/Kbd";
import {SmartLink} from "~/components/atoms/smart-link/SmartLink";
import {Accordion} from "~/components/molecules/accordion/Accordion";
import {Callout} from "~/components/molecules/callout/Callout";
import {Card, CardGroup} from "~/components/molecules/card/Card";
import {CodeBlock} from "~/components/molecules/code-block/CodeBlock";
import {CodeGroup} from "~/components/molecules/code-group/CodeGroup";
import {Endpoint} from "~/components/molecules/endpoint/Endpoint";
import {Heading} from "~/components/molecules/heading/Heading";
import {Screenshot} from "~/components/molecules/screenshot/Screenshot";
import {Step, Steps} from "~/components/molecules/steps/Steps";
import {Tab, Tabs} from "~/components/molecules/tabs/Tabs";
import {Diagram} from "~/components/organisms/diagram/Diagram";

function Table(props: TableHTMLAttributes<HTMLTableElement>) {
  return (
    <div className="table-scroll" tabIndex={0}>
      <table {...props} />
    </div>
  );
}

export const contentComponents = {
  Accordion,
  Badge: ({variant, children}: {variant?: BadgeVariant; children: string}) => (
    <Badge variant={variant ?? "accent"}>{children}</Badge>
  ),
  Callout,
  Card,
  CardGroup,
  CodeGroup,
  Diagram,
  Endpoint,
  Kbd,
  Screenshot,
  Step,
  Steps,
  Tab,
  Tabs
};

export const mdxComponents: MDXComponents = {
  ...contentComponents,
  a: SmartLink,
  pre: CodeBlock,
  table: Table,
  h2: (props: HTMLAttributes<HTMLHeadingElement>) => <Heading level={2} {...props} />,
  h3: (props: HTMLAttributes<HTMLHeadingElement>) => <Heading level={3} {...props} />,
  h4: (props: HTMLAttributes<HTMLHeadingElement>) => <Heading level={4} {...props} />
};
