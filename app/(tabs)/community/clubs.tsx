import { Redirect, type Href } from "expo-router";

/** Endereço antigo: os clubes agora são a página inicial da Comunidade. */
export default function ClubsRedirect() {
  return <Redirect href={"/community" as Href} />;
}
