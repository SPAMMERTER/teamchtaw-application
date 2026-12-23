import { Fragment } from "react";
import { messageLinks } from "@/features/message-links";
import styles from "./message-text.module.css";

export function MessageText({ text }: { text: string }) {
  return <>{messageLinks(text).map((part, index) => part.href
    ? <a className={styles.link} href={part.href} target="_blank" rel="noopener noreferrer" key={index}>{part.text}</a>
    : <Fragment key={index}>{part.text}</Fragment>)}</>;
}
