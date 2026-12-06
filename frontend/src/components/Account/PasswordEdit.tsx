import { useForm, SubmitHandler } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useUpdatePassword } from "../../hooks/reactQuery/update/useUpdatePassword";
import { InputContainer } from "../App/InputContainer";
import { ReactHookFormInput } from "../App/ReactHookFormInput";
import { Form } from "../App/Form";
import { Button } from "../Buttons/Button";
import { FC } from "react";
import { ErrorMsg } from "../Msg/ErrorMsg";

interface PasswordFormValues {
  currentPassword: string;
  newPassword: string;
  newPasswordConfirm: string;
}

export const PasswordEdit: FC = () => {
  const {
    updatePassword,
    isPendingUpdatePassword,
    isErrorUpdatePassword,
    errorUpdatePassword,
  } = useUpdatePassword();
  const { t } = useTranslation();

  const {
    register,
    handleSubmit,
    formState: { errors },
    trigger,
  } = useForm<PasswordFormValues>();

  const onSubmit: SubmitHandler<PasswordFormValues> = async data => {
    updatePassword(data);
  };

  return (
    <Form onSubmit={handleSubmit(onSubmit)}>

      <InputContainer
        label={t("currentPassword")}
        fieldError={errors.currentPassword}
        htmlFor="currentPassword"
      >
        <ReactHookFormInput<PasswordFormValues>
          register={register}
          name="currentPassword"
          type="password"
          required={t("formValidation.mandatory.currentPassword")}
          placeholder={t("currentPassword")}
          trigger={trigger}
        />
      </InputContainer>

      <InputContainer
        label={t("newPassword")}
        fieldError={errors.newPassword}
        htmlFor="newPassword"
      >
        <ReactHookFormInput<PasswordFormValues>
          register={register}
          name="newPassword"
          type="password"
          required={t("formValidation.mandatory.newPassword")}
          placeholder={t("newPassword")}
          trigger={trigger}
        />
      </InputContainer>

      <InputContainer
        label={t("newPasswordConfirm")}
        fieldError={errors.newPasswordConfirm}
        htmlFor="newPasswordConfirm"
      >
        <ReactHookFormInput<PasswordFormValues>
          register={register}
          name="newPasswordConfirm"
          type="password"
          required={t("formValidation.mandatory.newPasswordConfirm")}
          placeholder={t("newPasswordConfirm")}
          trigger={trigger}
        />
      </InputContainer>
      {isErrorUpdatePassword && <ErrorMsg msg={errorUpdatePassword?.message} />}
      <Button
        type="submit"
        disabled={isPendingUpdatePassword}
        variant="primary"
        addedClassName="self-center"
      >
        {t("btnSubmit")}
      </Button>
    </Form>
  );
};
