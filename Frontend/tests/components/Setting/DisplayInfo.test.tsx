import { screen, render } from "@testing-library/react";
import { AtSign } from "lucide-react";

import DisplayInfo from "@/components/Settings/DisplayInfo";

const prop = {
    infoType: "UserName",
    infoContent: "nesmaosama",
    icon: <AtSign className="settings-icons" />,
    dataTest: "icon",
};
describe(" Display Info", () => {
    describe("Render", () => {
        it(`should show ${prop.infoType} `, () => {
            render(<DisplayInfo prop={prop} />);
            const userName = screen.getByText(prop.infoContent);
            expect(userName).toBeInTheDocument();
        });
        it(`should show ${prop.infoType} as a field name `, () => {
            render(<DisplayInfo prop={prop} />);
            const userNameField = screen.getByText(prop.infoType);
            expect(userNameField).toBeInTheDocument();
        });
        it(`should show  ${prop.infoType} icon `, () => {
            render(<DisplayInfo prop={prop} />);
            const userNameIcon = screen.getByTestId("icon");
            expect(userNameIcon).toBeInTheDocument();
        });
    });
});
