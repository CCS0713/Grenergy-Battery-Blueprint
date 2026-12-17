import { queryOptions } from "@tanstack/react-query";
import { getFormDefinition } from "./questionnaire.functions";

export const formDefinitionQuery = queryOptions({
  queryKey: ["form-definition"],
  queryFn: () => getFormDefinition(),
  staleTime: 60_000,
});
