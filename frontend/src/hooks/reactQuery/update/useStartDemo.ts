import { useMutation, useQueryClient } from "@tanstack/react-query";
import authApiService from "../../../services/authApiService";
import { User } from "../../../../../shared/types/user";

export function useStartDemo() {
  const queryClient = useQueryClient();
  const {
    mutate: startDemo,
    isPending: isPendingDemo,
    isError: isErrorDemo,
    error: errorDemo,
  } = useMutation({
    mutationFn: () => authApiService.startDemo(),
    onSuccess: (data: User) => {
      queryClient.setQueryData(["loggedInUser"], data);
    },
  });
  return { startDemo, isPendingDemo, isErrorDemo, errorDemo };
}
