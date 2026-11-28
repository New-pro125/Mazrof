"use client";
import { useState, useEffect } from "react";

import { useRouter } from "next/navigation";

import { updateProfile } from "@/services/Settings";
import { Button } from "@/shared/ui/button";
import { Slider } from "@/shared/ui/slider";
import { useSettings, useSettingsPageType } from "@/store/settings";
import { useWhoAmI } from "@/store/user";
import { failResponse, genericResponse, successResponse } from "@/types/api";
import { SettingsObject, UpdatedSettingResponse } from "@/types/settings";
import { WhoAmI } from "@/types/user";

import Nav from "./Nav";

function Storage() {
    const { settingPageName } = useSettingsPageType();
    const isShowStorage = settingPageName === "Storage";
    const { settings, setSettings } = useSettings();
    const {user}=useWhoAmI()
    const router = useRouter();
    const defaultSizeDownload =
        settings?.autoDownloadSizeLimit !== undefined ? [settings.autoDownloadSizeLimit] : [50];
    const defaultSizeUpload =
        settings?.maxLimitFileSize !== undefined ? [settings.maxLimitFileSize] : [50];

    const [valueDownload, setValueDownload] = useState<number[]>(defaultSizeDownload);
    const [valueUpload, setValueUpload] = useState<number[]>(defaultSizeUpload);

    useEffect(() => {
        if (isShowStorage) {
            setValueDownload([settings?.autoDownloadSizeLimit ?? 50]);
            setValueUpload([settings?.maxLimitFileSize ?? 50]);
        }
    }, [settings?.autoDownloadSizeLimit, settings?.maxLimitFileSize, isShowStorage]);

    async function saveToBackend(sizeDownload: number[], sizeUpload: number[]) {
        const updates = {
            autoDownloadSizeLimit: sizeDownload[0],
            maxLimitFileSize: sizeUpload[0],
        };
        const response: genericResponse<UpdatedSettingResponse> = await updateProfile(updates,user as WhoAmI);
        if (response.status === "fail") {
            const failApiResponse = response as failResponse;
            if (
                failApiResponse?.error?.statusCode === 401 ||
                failApiResponse?.error?.statusCode === 404
            ) {
                router.push("/login");
            } else router.push("/Error");
        } else {
            const data: UpdatedSettingResponse = (
                response as successResponse<UpdatedSettingResponse>
            ).data;
            console.log(data);
            const user: SettingsObject = data.updatedUser;
            setSettings(user);
        }
    }

    return (
        <div className={` ${!isShowStorage && "hidden"} settings-layout`}>
            <Nav />
            <h2 className="text-violet-500">Automatic media download</h2>
            <div className="flex w-full flex-col gap-11">
                <div className="flex w-full flex-col gap-5">
                    <div className="flex w-full justify-between">
                        <h2>Max Media Size Auto Download</h2>
                        <h2>{valueDownload} MB</h2>
                    </div>

                    <Slider
                        value={valueDownload}
                        max={500}
                        step={1}
                        className="w-full"
                        onValueChange={(size: number[]) => setValueDownload(size)}
                        data-testid="download"
                    />
                </div>
                <div className="flex w-full flex-col gap-5">
                    <div className="flex w-full justify-between">
                        <h2>Max Media Size Upload</h2>
                        <h2>{valueUpload} MB</h2>
                    </div>

                    <Slider
                        value={valueUpload}
                        max={500}
                        step={1}
                        className="w-full"
                        onValueChange={(size: number[]) => setValueUpload(size)}
                        data-testid="upload"
                    />
                </div>
            </div>
            <Button
                onClick={() => saveToBackend(valueDownload, valueUpload)}
                variant="ghost"
                className="mx-auto my-10 text-lg"
            >
                Save
            </Button>
        </div>
    );
}

export default Storage;
