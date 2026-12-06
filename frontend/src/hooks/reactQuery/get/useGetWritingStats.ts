import { useQuery } from "@tanstack/react-query";
import bookApiService from "../../../services/bookApiService";
import { useLoginWithToken } from "./useLoginWithToken";

/** The signed-in author's book and word totals, for the profile strip on Home. */
export function useGetWritingStats(enabled: boolean) {
  const { loggedInUser } = useLoginWithToken();
  const { data: writingStats } = useQuery({
    queryKey: ["writingStats", loggedInUser?.id],
    queryFn: ({ signal }) => bookApiService.getWritingStats(signal),
    enabled: enabled && !!loggedInUser,
    retry: 1,
  });
  return { writingStats };
}
