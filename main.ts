// LEVERINGSROBOT 2.0 | Microsoft MakeCode for LEGO MINDSTORMS EV3
// B venstre hjul, C hoejre hjul. 1 tryk (valgfri), 2 gyro, 3 farve.
// Start ved sort med front mod groent. Hold robotten i ro under kalibrering.
// Enter starter. Venstre afbryder hele turen. Hoejre viser sensorer i hvile.

// Hver etape: drej FOER koersel, find farven, fortsaet i det angivne antal ms.
// Positive vinkler driver kun B, negative kun C. Behold banens originale vinkler.
interface Etape {
    drej: number
    farve: ColorSensorColor
    efterMs: number
}
const ud: Etape[] = [
    { drej:   0, farve: ColorSensorColor.Green, efterMs: 300 },
    { drej:  80, farve: ColorSensorColor.Blue,  efterMs: 300 },
    { drej:  80, farve: ColorSensorColor.Red,   efterMs: 300 }
]
const hjem: Etape[] = [
    { drej: 170, farve: ColorSensorColor.Blue,  efterMs: 300 },
    { drej: -80, farve: ColorSensorColor.Green, efterMs: 300 },
    { drej: -80, farve: ColorSensorColor.Black, efterMs: 500 }
]

const FART = 50
const DREJ_FART = 20
const FIN_FART = 12
const GYRO_TEGN = 1       // Brug -1 hvis vinklen falder ved et hoejresving.
const KURS_GAIN = 2       // Styrekorrektion pr. grad
const MAKS_STYRING = 35
const FARVE_PROEVER = 3
const ETAPE_MS = 15000    // Laengste ventetid paa en farve
const DREJ_MS = 9000
const STILSTAND_MS = 700
const TICK_MS = 20
const MOTOR_MS = 180      // Hver kommando udloeber, hvis styringen gaar i staa.

let aktiv = false
let fejl = ""
let etapeNavn = ""
let positiv = false

function farveNavn(farve: ColorSensorColor): string {
    if (farve == ColorSensorColor.Green) return "Groen"
    if (farve == ColorSensorColor.Blue) return "Blaa"
    if (farve == ColorSensorColor.Red) return "Roed"
    if (farve == ColorSensorColor.Black) return "Sort"
    if (farve == ColorSensorColor.White) return "Hvid"
    if (farve == ColorSensorColor.Yellow) return "Gul"
    if (farve == ColorSensorColor.Brown) return "Brun"
    return "Ingen"
}

function vis(titel: string, tekst: string, tip: string) {
    brick.clearScreen()
    brick.printString(titel, 1, 1, brick.PrintStyle.WhiteOnBlack)
    brick.printString(tekst, 4)
    brick.printString(tip, 7)
    brick.printString("Batteri " + brick.batteryInfo(BatteryProperty.Level) + "%", 10)
    if (aktiv) brick.printString("VENSTRE  Stop", 12)
}

function afbryd(besked: string): boolean {
    if (fejl == "") fejl = besked
    motors.largeBC.stop()
    brick.setStatusLight(StatusLight.RedFlash)
    return false
}

// Fejlen nulstilles kun ved en ny start. En ventende funktion maa ikke genstarte.
brick.buttonLeft.onEvent(ButtonEvent.Pressed, function () {
    if (aktiv) afbryd("Stoppet med VENSTRE")
})

function klar(): boolean {
    if (brick.buttonLeft.isPressed()) return afbryd("Stoppet med VENSTRE")
    if (fejl != "") return false
    if (!sensors.gyro2.isActive()) return afbryd("Tjek gyro i port 2")
    if (!sensors.color3.isActive()) return afbryd("Tjek farve i port 3")
    return true
}

function vent(ms: number): boolean {
    const start = control.millis()
    while (control.millis() - start < ms) {
        if (!klar()) return false
        pause(TICK_MS)
    }
    return klar()
}

function vinkel(): number {
    return GYRO_TEGN * sensors.gyro2.angle()
}

function drej(grader: number): boolean {
    vis(etapeNavn, "Drejer " + grader + " grader", "Hold afstand")
    const nul = vinkel()
    const retning = grader > 0 ? 1 : -1
    const start = control.millis()
    let sidst = start
    let fremgang = 0
    while (klar()) {
        const drejet = retning * (vinkel() - nul)
        const rest = Math.abs(grader) - drejet
        const nu = control.millis()
        if (drejet < -5) return afbryd("Tjek B/C og GYRO_TEGN")
        if (nu - start >= DREJ_MS) return afbryd("Drej tog for lang tid")
        if (rest <= 1) {
            motors.largeBC.stop()
            if (!vent(150)) return false
            if (Math.abs(vinkel() - nul - grader) > 8) return afbryd("Tjek drejevinkel")
            return klar()
        }
        if (drejet >= fremgang + 2) {
            fremgang = drejet
            sidst = nu
        }
        if (nu - sidst >= STILSTAND_MS) return afbryd("Drej staar stille")
        const fart = rest > 18 ? DREJ_FART : FIN_FART
        if (!klar()) return false
        if (grader > 0) motors.largeBC.tank(fart, 0, MOTOR_MS)
        else motors.largeBC.tank(0, fart, MOTOR_MS)
        pause(TICK_MS)
    }
    return false
}

function koer(etape: Etape): boolean {
    vis(etapeNavn, "Soeger " + farveNavn(etape.farve), "Holder kurs med gyro")
    const kurs = vinkel()
    const start = control.millis()
    let kontrol = start
    let b = motors.largeB.angle()
    let c = motors.largeC.angle()
    let antal = 0
    let fundet = 0

    while (klar()) {
        // Maal efterkoersel fra FOERSTE match, saa filtrering ikke flytter stoppet.
        if (antal < FARVE_PROEVER) {
            if (sensors.color3.color() == etape.farve) {
                if (antal == 0) fundet = control.millis()
                antal++
            } else {
                antal = 0
            }
        }
        const nu = control.millis()
        if (antal >= FARVE_PROEVER) {
            if (nu - fundet >= etape.efterMs) {
                motors.largeBC.stop()
                return vent(150)
            }
        } else if (nu - start >= ETAPE_MS) {
            return afbryd("Mangler " + farveNavn(etape.farve))
        }

        // Tjek ogsaa hjulene ved stor kursfejl, hvis et hjul er blokeret.
        const afvigelse = kurs - vinkel()
        if (nu - kontrol >= STILSTAND_MS || Math.abs(afvigelse) > 30) {
            const nyB = motors.largeB.angle()
            const nyC = motors.largeC.angle()
            const deltaB = Math.abs(nyB - b)
            const deltaC = Math.abs(nyC - c)
            if (deltaB < 5 && deltaC >= 30) return afbryd("Tjek motor B")
            if (deltaC < 5 && deltaB >= 30) return afbryd("Tjek motor C")
            if (Math.abs(afvigelse) > 30) return afbryd("For stor kursfejl")
            if (deltaB < 5 || deltaC < 5) return afbryd("Tjek begge motorer")
            b = nyB
            c = nyC
            kontrol = nu
        }
        const styring = Math.clamp(-MAKS_STYRING, MAKS_STYRING, afvigelse * KURS_GAIN)
        const fart = Math.min(FART, 20 + Math.floor((nu - start) / 10))
        if (!klar()) return false
        motors.largeBC.steer(styring, fart, MOTOR_MS)
        pause(TICK_MS)
    }
    return false
}

function foelg(rute: Etape[], navn: string): boolean {
    for (let i = 0; i < rute.length; i++) {
        const etape = rute[i]
        etapeNavn = navn + " " + (i + 1) + "/" + rute.length + "  " + farveNavn(etape.farve)
        if (!klar()) return false
        if (etape.drej != 0 && !drej(etape.drej)) return false
        if (!koer(etape)) return false
    }
    return true
}

function vurder(): boolean {
    etapeNavn = "Vurder leveringen"
    brick.setStatusLight(StatusLight.OrangePulse)
    vis(etapeNavn, "OP / TRYK  God", "NED        Daarlig")
    music.playSoundEffect(sounds.expressionsFanfare)
    // En knap, der holdes nede ved ankomst, er ikke en stemme.
    let frigivet = false
    let valgt = false
    while (klar()) {
        const ja = brick.buttonUp.isPressed() || sensors.touch1.isPressed()
        const nej = brick.buttonDown.isPressed()
        if (!ja && !nej) {
            if (valgt) break
            frigivet = true
        } else if (!valgt && frigivet && ja != nej) {
            positiv = ja
            valgt = true
            brick.showImage(positiv ? images.informationThumbsUp : images.informationThumbsDown, 0)
            music.playSoundEffect(positiv ? sounds.systemConfirm : sounds.expressionsCrying)
        } else if (ja && nej) {
            frigivet = false
        }
        pause(TICK_MS)
    }
    if (!klar()) return false
    vis("Tak for din vurdering", "Koerer hjem om 1 sekund", "Hold afstand")
    return vent(1000)
}

function levering(): boolean {
    etapeNavn = "Klargoering"
    vis(etapeNavn, "Kalibrerer gyro", "Hold robotten i ro")
    const start = control.millis()
    while ((!sensors.gyro2.isActive() || !sensors.color3.isActive()) &&
           fejl == "" && control.millis() - start < 3000) pause(50)
    if (!klar()) return false
    sensors.color3.color() // Skift sensortilstand mens motorerne er stoppet.
    if (!klar()) return false
    sensors.gyro2.calibrate()
    if (!klar()) return false
    if (Math.abs(sensors.gyro2.rate()) > 4) return afbryd("Hold gyro i ro")
    brick.setStatusLight(StatusLight.GreenPulse)
    if (!foelg(ud, "Ud")) return false
    if (!vurder()) return false
    brick.setStatusLight(StatusLight.GreenPulse)
    return foelg(hjem, "Hjem")
}

function startTur() {
    aktiv = true
    fejl = ""
    positiv = false
    const start = control.millis()
    const gennemfoert = levering()
    motors.largeBC.stop()
    aktiv = false
    if (gennemfoert && fejl == "") {
        brick.setStatusLight(StatusLight.Green)
        music.playSoundEffect(positiv ? sounds.communicationGoodJob : sounds.expressionsBoo)
        vis("Hjemme  " + Math.floor((control.millis() - start) / 1000) + " s",
            positiv ? "Vurdering  God" : "Vurdering  Daarlig", "ENTER  Ny tur")
    } else {
        brick.setStatusLight(StatusLight.RedFlash)
        vis("STOP  " + etapeNavn, fejl, "Ret fejl. Start fra sort.")
        brick.printString("ENTER  Ny tur", 12)
    }
}

function sensorTest() {
    vis("Sensortest", "", "VENSTRE  Tilbage")
    brick.printString("Drej til hoejre: gyro +", 12)
    brick.buttonLeft.wasPressed()
    while (!brick.buttonLeft.wasPressed() && !brick.buttonLeft.isPressed()) {
        brick.showString(sensors.gyro2.isActive() ? "2  Gyro  " + vinkel() : "2  Gyro mangler", 3)
        brick.showString(sensors.color3.isActive() ? "3  Farve  " + farveNavn(sensors.color3.color()) : "3  Farve mangler", 4)
        brick.showString(sensors.touch1.isPressed() ? "1  Tryk  Ja" : "1  Tryk  Nej", 5)
        brick.showString("B " + motors.largeB.angle() + "  C " + motors.largeC.angle(), 9)
        pause(100)
    }
    velkomst()
}

function velkomst() {
    brick.setStatusLight(StatusLight.Green)
    vis("LEVERINGSROBOT  2.0", "ENTER   Start fra sort", "HOEJRE  Test sensorer")
}

// Kun denne loekke kan starte en tur. Knaptryk under en tur bliver ikke sat i koe.
motors.largeBC.setBrake(true)
motors.largeBC.setPauseOnRun(false)
motors.largeBC.stop()
velkomst()
let startKlar = false
forever(function () {
    const enter = brick.buttonEnter.isPressed()
    const test = brick.buttonRight.isPressed()
    if (brick.buttonLeft.isPressed()) {
        startKlar = false
    } else if (!enter && !test) {
        startKlar = true
    } else if (startKlar) {
        startKlar = false
        if (test) sensorTest()
        else startTur()
    }
    pause(TICK_MS)
})
