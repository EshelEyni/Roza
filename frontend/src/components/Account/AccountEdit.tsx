import React from "react";
import { useForm, SubmitHandler } from "react-hook-form";
import { useUpdateUser } from "../../hooks/reactQuery/update/useUpdateUser";
import { useLoginWithToken } from "../../hooks/reactQuery/get/useLoginWithToken";
import { useTranslation } from "react-i18next";
import { getLanguages } from "../../services/utilService";
import { Button } from "../Buttons/Button";
import { InputContainer } from "../App/InputContainer";
import { ReactHookFormInput } from "../App/ReactHookFormInput";
import { Form } from "../App/Form";
import { ErrorMsg } from "../Msg/ErrorMsg";
import { Language } from "../../../../shared/types/system";

interface UserFormValues {
  username: string;
  fullname: string;
  email: string;
  language: Language;
  roles: string[];
}

export const AccountEdit: React.FC = () => {
  const { loggedInUser } = useLoginWithToken();
  const {
    updateUser,
    isPendindUpdateUser,
    isErrorUpdateUser,
    errorUpdateUser,
  } = useUpdateUser();
  const languages = getLanguages();
  const { t } = useTranslation();

  const {
    register,
    handleSubmit,
    formState: { errors },
    setValue,
    watch,
    trigger,
  } = useForm<UserFormValues>({
    defaultValues: {
      username: loggedInUser?.username || "",
      fullname: loggedInUser?.fullname || "",
      email: loggedInUser?.email || "",
      language: loggedInUser?.language || "en",
    },
  });

  const onSubmit: SubmitHandler<UserFormValues> = async data => {
    if (!loggedInUser) return;
    const userToUpdate = { ...loggedInUser, ...data };
    updateUser(userToUpdate);
  };

  function handleLanguageChange(language: Language) {
    setValue("language", language);
  }

  const selectedLanguage = watch("language");

  if (!loggedInUser) return null;
  return (
    <Form onSubmit={handleSubmit(onSubmit)}>

      <InputContainer
        label={t("username")}
        fieldError={errors.username}
        htmlFor="username"
      >
        <ReactHookFormInput<UserFormValues>
          register={register}
          name="username"
          required={t("formValidation.mandatory.username")}
          placeholder={t("username")}
          trigger={trigger}
        />
      </InputContainer>

      <InputContainer
        label={t("fullName")}
        fieldError={errors.fullname}
        htmlFor="fullname"
      >
        <ReactHookFormInput<UserFormValues>
          register={register}
          name="fullname"
          required={t("formValidation.mandatory.fullname")}
          placeholder={t("fullname")}
          trigger={trigger}
        />
      </InputContainer>

      <InputContainer
        label={t("email")}
        fieldError={errors.email}
        htmlFor="email"
      >
        <ReactHookFormInput<UserFormValues>
          register={register}
          name="email"
          type="email"
          required={t("formValidation.mandatory.email")}
          placeholder={t("email")}
          trigger={trigger}
        />
      </InputContainer>
      <InputContainer label={t("language")} fieldError={errors.language}>
        <div className="ui-segmented self-start">
          {languages.map(l => (
            <Button
              key={l.value}
              type="button"
              className=""
              isActive={selectedLanguage === l.value}
              onClick={() => handleLanguageChange(l.value)}
            >
              {l.name}
            </Button>
          ))}
        </div>
      </InputContainer>
      {isErrorUpdateUser && <ErrorMsg msg={errorUpdateUser?.message} />}
      <Button
        type="submit"
        disabled={isPendindUpdateUser}
        variant="primary"
        addedClassName="self-center"
      >
        {t("btnSubmit")}
      </Button>
    </Form>
  );
};
